import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { applyOp, crewOf, GROUP, messageInChannel, migrateSupport, readByUser, seedShared, spotsOf, type Op, type Shared } from "./apply";
import { isAdmin } from "./admin";
import { hashPassword, phoneDigits } from "./auth";
import type { Db, Job, Message, PayUnit, RegisterInput, Review, SupportNote, User } from "./types";

const KEY = "delo-db-v2";
const SESSION = "delo-session";

function uid() {
  return crypto.randomUUID();
}

function isRefusal(text: string) {
  return /выбрали другого|набор закрыт|снял вас|отменил|отказано/.test(text);
}

function readLocal(): { shared: Shared; sessionId: string | null } | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Db;
    if (!parsed.reviews || !parsed.users[0]?.login) return null;
    if (!parsed.messages) parsed.messages = [];
    parsed.support = migrateSupport(parsed.support);
    const { sessionId, ...shared } = parsed;
    return { shared, sessionId };
  } catch {
    return null;
  }
}

type Store = {
  db: Db;
  me: User | null;
  login: (identifier: string, password: string) => Promise<string | null>;
  register: (input: RegisterInput) => Promise<string | null>;
  leave: () => void;
  banUser: (userId: string, banned: boolean) => void;
  sendSupport: (text: string) => void;
  replySupport: (ticketId: string, text: string) => void;
  closeSupport: (ticketId: string) => void;
  markSupportRead: () => void;
  markSupportAdminRead: (ticketId: string) => void;
  resetAll: () => void;
  postJob: (title: string, details: string, scheduledAt: number, amount: number, unit: PayUnit, spots: number) => void;
  seeJob: (jobId: string) => void;
  swipe: (jobId: string, dir: "left" | "right") => void;
  closeJob: (jobId: string, status: "done" | "failed") => void;
  confirmDone: (jobId: string) => void;
  cancelJob: (jobId: string) => void;
  pickWorker: (jobId: string, workerId: string) => void;
  dropWorker: (jobId: string, workerId: string) => void;
  startJob: (jobId: string) => void;
  sendMessage: (jobId: string, text: string, withId: string) => void;
  markRead: (jobId: string, withId: string) => void;
  messagesFor: (jobId: string, withId: string) => Message[];
  addReview: (jobId: string, targetId: string, score: number, text: string) => void;
  markSeen: () => void;
  dismissNotice: (noticeId: string) => void;
  deck: Job[];
  myJobs: Job[];
  activeJobs: Job[];
  fresh: number;
  userById: (id: string) => User | undefined;
  reviewsAbout: (userId: string) => Review[];
  ratingOf: (userId: string) => number | null;
  doneCount: (userId: string) => number;
  postedDoneCount: (userId: string) => number;
  reviewSlots: (targetId: string) => Job[];
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [shared, setShared] = useState<Shared>(seedShared);
  const [sessionId, setSessionId] = useState<string | null>(() => localStorage.getItem(SESSION));
  const rev = useRef(0);
  const queued = useRef(Promise.resolve());
  const ready = useRef(false);
  const pending = useRef<Array<{ op: Op; resolve: (db: Shared | null) => void }>>([]);
  const db = useMemo<Db>(() => ({ ...shared, sessionId }), [shared, sessionId]);

  useEffect(() => {
    if (sessionId) localStorage.setItem(SESSION, sessionId);
    else localStorage.removeItem(SESSION);
  }, [sessionId]);

  const send = useCallback((op: Op) => {
    const task = queued.current.then(async () => {
      const res = await fetch("/api/op", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(op),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { rev: number; db: Shared };
      if (body.rev >= rev.current) {
        rev.current = body.rev;
        setShared(body.db);
      }
      return body.db;
    });
    queued.current = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }, []);

  const commit = useCallback(
    (op: Op) => {
      setShared((prev) => applyOp(prev, op));
      if (!ready.current) {
        return new Promise<Shared | null>((resolve) => {
          pending.current.push({ op, resolve });
        });
      }
      return send(op);
    },
    [send],
  );

  useEffect(() => {
    let stop = false;
    const applyRemote = (body: { rev: number; db: Shared }) => {
      if (stop || body.rev <= rev.current) return;
      rev.current = body.rev;
      setShared(body.db);
    };
    const pull = async () => {
      const res = await fetch("/api/db");
      if (!res.ok) return;
      applyRemote((await res.json()) as { rev: number; db: Shared });
    };
    void (async () => {
      const res = await fetch("/api/db");
      if (!res.ok || stop) return;
      const current = (await res.json()) as { rev: number; fresh: boolean; db: Shared };
      const local = readLocal();
      if (!localStorage.getItem(SESSION) && local?.sessionId) setSessionId(local.sessionId);
      if (current.fresh && local) {
        const adopted = await fetch("/api/adopt", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(local.shared),
        });
        if (adopted.ok) applyRemote((await adopted.json()) as { rev: number; db: Shared });
        else applyRemote(current);
      } else {
        applyRemote(current);
      }
      ready.current = true;
      const waiting = pending.current.splice(0);
      for (const item of waiting) item.resolve(await send(item.op));
    })();
    const id = window.setInterval(() => void pull(), 1200);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  const api = useMemo<Store>(() => {
    const me = db.users.find((user) => user.id === db.sessionId) ?? null;
    const userById = (id: string) => db.users.find((user) => user.id === id);

    const visibleNotices = me
      ? db.notices.filter((item) => {
          if (item.audience === "user") return item.userId === me.id;
          const job = db.jobs.find((entry) => entry.id === item.jobId);
          return job?.clientId !== me.id;
        })
      : [];
    const readIds = new Set(
      db.reads.filter((mark) => mark.userId === me?.id).map((mark) => mark.noticeId),
    );

    const deck = me
      ? db.jobs.filter(
          (job) =>
            job.status === "open" &&
            job.clientId !== me.id &&
            !db.swipes.some((swipe) => swipe.jobId === job.id && swipe.userId === me.id && swipe.dir === "right"),
        )
      : [];

    const myJobs = me ? db.jobs.filter((job) => job.clientId === me.id) : [];

    const activeJobs = me
      ? db.jobs
          .filter((job) => crewOf(job).includes(me.id) && (job.status === "taken" || job.status === "open"))
          .sort((a, b) => (a.scheduledAt ?? a.takenAt ?? 0) - (b.scheduledAt ?? b.takenAt ?? 0))
      : [];

    const reviewsAbout = (userId: string) =>
      db.reviews
        .filter((review) => review.targetId === userId)
        .sort((a, b) => b.createdAt - a.createdAt);

    const ratingOf = (userId: string) => {
      const list = reviewsAbout(userId);
      if (!list.length) return null;
      return list.reduce((sum, review) => sum + review.score, 0) / list.length;
    };

    const doneCount = (userId: string) =>
      db.jobs.filter((job) => job.status === "done" && crewOf(job).includes(userId)).length;

    const postedDoneCount = (userId: string) =>
      db.jobs.filter((job) => job.clientId === userId && job.status === "done").length;

    const reviewSlots = (targetId: string) => {
      if (!me || me.id === targetId) return [];
      return db.jobs.filter((job) => {
        const closed = job.status === "done" || job.status === "failed";
        const crew = crewOf(job);
        const pair =
          (job.clientId === me.id && crew.includes(targetId)) ||
          (crew.includes(me.id) && job.clientId === targetId);
        const already = db.reviews.some(
          (review) => review.jobId === job.id && review.authorId === me.id && review.targetId === targetId,
        );
        return closed && pair && !already;
      });
    };

    return {
      db,
      me,
      userById,
      deck,
      myJobs,
      activeJobs,
      fresh: visibleNotices.filter((item) => !readIds.has(item.id)).length,
      reviewsAbout,
      ratingOf,
      doneCount,
      postedDoneCount,
      reviewSlots,
      messagesFor: (jobId, withId) =>
        db.messages
          .filter((message) => {
            if (message.jobId !== jobId) return false;
            if (withId === GROUP) {
              if (message.withId === GROUP) return true;
              const crew = crewOf(db.jobs.find((job) => job.id === jobId) ?? {});
              return crew.length === 1 && (message.withId === crew[0] || !message.withId);
            }
            const workerId = db.jobs.find((job) => job.id === jobId)?.workerId;
            return message.withId === withId || (!message.withId && withId === workerId);
          })
          .sort((a, b) => a.createdAt - b.createdAt),
      login: async (phoneInput, password) => {
        const phone = phoneDigits(phoneInput);
        if (phone.length !== 11) return "Телефон — 11 цифр, с +7";
        const user = db.users.find((item) => item.phone === phone);
        if (!user) return "Неверный телефон или пароль";
        const hash = await hashPassword(user.passwordSalt, password);
        if (hash !== user.passwordHash) return "Неверный телефон или пароль";
        setSessionId(user.id);
        return null;
      },
      register: async (input) => {
        const name = input.name.trim();
        const phone = phoneDigits(input.phone);
        if (!name) return "Заполни имя";
        if (phone.length !== 11) return "Телефон — 11 цифр, с +7";
        if (input.password.length < 6) return "Пароль короче 6 символов";
        if (db.users.some((user) => user.phone === phone || user.login === phone)) return "Телефон занят";
        const passwordSalt = uid();
        const passwordHash = await hashPassword(passwordSalt, input.password);
        const user: User = {
          id: uid(),
          name,
          login: phone,
          phone,
          passwordSalt,
          passwordHash,
        };
        const saved = await commit({ id: uid(), type: "register", user });
        if (!saved?.users.some((item) => item.id === user.id)) return "Телефон занят";
        setSessionId(user.id);
        return null;
      },
      leave: () => setSessionId(null),
      banUser: (userId, banned) => {
        if (!me || !isAdmin(me) || userId === me.id) return;
        void commit({ id: uid(), type: "ban", adminId: me.id, userId, banned });
      },
      sendSupport: (text) => {
        if (!me || isAdmin(me)) return;
        if ((db.support ?? []).some((ticket) => ticket.userId === me.id && ticket.closed)) return;
        const clean = text.trim();
        if (!clean) return;
        const note: SupportNote = { id: uid(), userId: me.id, text: clean, createdAt: Date.now() };
        void commit({ id: uid(), type: "support", note });
      },
      replySupport: (ticketId, text) => {
        if (!me || !isAdmin(me)) return;
        const clean = text.trim();
        if (!clean) return;
        void commit({
          id: uid(),
          type: "support-reply",
          adminId: me.id,
          ticketId,
          messageId: uid(),
          text: clean,
          at: Date.now(),
        });
      },
      closeSupport: (ticketId) => {
        if (!me || !isAdmin(me)) return;
        void commit({ id: uid(), type: "support-close", adminId: me.id, ticketId });
      },
      markSupportRead: () => {
        if (!me || isAdmin(me)) return;
        void commit({ id: uid(), type: "support-read", userId: me.id, at: Date.now() });
      },
      markSupportAdminRead: (ticketId) => {
        if (!me || !isAdmin(me)) return;
        void commit({ id: uid(), type: "support-admin-read", adminId: me.id, ticketId, at: Date.now() });
      },
      resetAll: () => {
        const admin = db.users.find((user) => isAdmin(user)) ?? (me && isAdmin(me) ? me : null);
        if (!admin) return;
        void commit({ id: uid(), type: "reset", adminId: admin.id });
      },
      seeJob: (jobId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "see", jobId, userId: me.id });
      },
      postJob: (title, details, scheduledAt, amount, unit, spots) => {
        if (!me || me.banned || !amount || !unit) return;
        const job: Job = {
          id: uid(),
          clientId: me.id,
          title: title.trim(),
          details: details.trim(),
          minutes: 60,
          createdAt: Date.now(),
          status: "open",
          views: [],
          scheduledAt,
          spots: spotsOf({ spots }),
          payAmount: amount,
          payUnit: unit,
        };
        void commit({
          id: uid(),
          type: "post",
          job,
          notice: {
            id: uid(),
            audience: "workers",
            jobId: job.id,
            text: `Новое дело: ${job.title}`,
            createdAt: Date.now(),
          },
        });
      },
      swipe: (jobId, dir) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "swipe", jobId, userId: me.id, name: me.name, dir, noticeId: uid() });
      },
      pickWorker: (jobId, workerId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "pick", jobId, userId: me.id, name: me.name, workerId, noticeId: uid() });
      },
      dropWorker: (jobId, workerId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "unpick", jobId, userId: me.id, name: me.name, workerId, noticeId: uid() });
      },
      startJob: (jobId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "start", jobId, userId: me.id, name: me.name, noticeId: uid() });
      },
      closeJob: (jobId, status) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "close", jobId, userId: me.id, name: me.name, status, noticeId: uid() });
      },
      confirmDone: (jobId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "confirm", jobId, userId: me.id, name: me.name, noticeId: uid() });
      },
      sendMessage: (jobId, text, withId) => {
        if (!me || me.banned) return;
        const clean = text.trim();
        if (!clean || !withId) return;
        const job = db.jobs.find((item) => item.id === jobId);
        if (!job || (job.status !== "open" && job.status !== "taken")) return;
        const crew = crewOf(job);
        if (withId === GROUP) {
          if (!crew.length || (me.id !== job.clientId && !crew.includes(me.id))) return;
          const members = [job.clientId, ...crew];
          const message: Message = {
            id: uid(),
            jobId,
            authorId: me.id,
            withId: GROUP,
            text: clean,
            createdAt: Date.now(),
          };
          void commit({
            id: uid(),
            type: "message",
            message,
            notice: members
              .filter((userId, index) => userId !== me.id && members.indexOf(userId) === index)
              .map((userId) => ({
                id: uid(),
                audience: "user" as const,
                userId,
                jobId,
                text: `${me.name}: ${clean}`,
                createdAt: Date.now(),
              })),
          });
          return;
        }
        if (me.id !== job.clientId && me.id !== withId) return;
        const otherId = me.id === withId ? job.clientId : withId;
        const message: Message = {
          id: uid(),
          jobId,
          authorId: me.id,
          withId,
          text: clean,
          createdAt: Date.now(),
        };
        void commit({
          id: uid(),
          type: "message",
          message,
          notice: otherId
            ? {
                id: uid(),
                audience: "user",
                userId: otherId,
                jobId,
                text: `${me.name}: ${clean}`,
                createdAt: Date.now(),
              }
            : null,
        });
      },
      markRead: (jobId, withId) => {
        if (!me || me.banned) return;
        const job = db.jobs.find((item) => item.id === jobId);
        if (!job) return;
        const unread = db.messages.some(
          (message) =>
            messageInChannel(message, jobId, withId, job) &&
            message.authorId !== me.id &&
            !readByUser(message, me.id),
        );
        if (!unread) return;
        void commit({ id: uid(), type: "receipt", jobId, withId, userId: me.id, at: Date.now() });
      },
      cancelJob: (jobId) => {
        if (!me || me.banned) return;
        void commit({ id: uid(), type: "cancel", jobId, userId: me.id, name: me.name, noticeId: uid() });
      },
      addReview: (jobId, targetId, score, text) => {
        if (!me || me.banned) return;
        const clean = text.trim();
        if (!clean || score < 1 || score > 5) return;
        const job = db.jobs.find((item) => item.id === jobId);
        if (!job || (job.status !== "done" && job.status !== "failed")) return;
        const review: Review = {
          id: uid(),
          jobId,
          authorId: me.id,
          targetId,
          outcome: job.status,
          score,
          text: clean,
          createdAt: Date.now(),
        };
        void commit({ id: uid(), type: "review", review });
      },
      markSeen: () => {
        if (!me || me.banned) return;
        const mine = db.notices.filter((item) => {
          if (item.audience === "user") return item.userId === me.id;
          const job = db.jobs.find((entry) => entry.id === item.jobId);
          return job?.clientId !== me.id;
        });
        const have = new Set(db.reads.filter((mark) => mark.userId === me.id).map((mark) => mark.noticeId));
        const noticeIds = mine
          .filter((item) => !have.has(item.id) && !isRefusal(item.text))
          .map((item) => item.id);
        if (!noticeIds.length) return;
        void commit({ id: uid(), type: "read", userId: me.id, noticeIds });
      },
      dismissNotice: (noticeId) => {
        if (!me || me.banned) return;
        const have = db.reads.some((mark) => mark.userId === me.id && mark.noticeId === noticeId);
        if (have) return;
        void commit({ id: uid(), type: "read", userId: me.id, noticeIds: [noticeId] });
      },
    };
  }, [commit, db]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const store = useContext(Ctx);
  if (!store) throw new Error("store");
  return store;
}
