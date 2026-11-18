import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { hashPassword, normalizeLogin, phoneDigits } from "./auth";
import type { Db, Job, Notice, RegisterInput, Review, User } from "./types";

const KEY = "delo-db-v2";

function uid() {
  return crypto.randomUUID();
}

function seed(): Db {
  const lena: User = {
    id: "demo-lena",
    name: "Лена",
    login: "lena",
    phone: "79000000001",
    passwordSalt: "lena-salt",
    passwordHash: "d7ad252cc23b101df153d4471badfb17be1c0fffe941ad98c5c6f93486bd6214",
  };
  return {
    users: [lena],
    jobs: [
      {
        id: "demo-sofa",
        clientId: lena.id,
        title: "Спустить диван",
        details: "Второй этаж, лифта нет. Диван у двери, нужен один человек.",
        minutes: 40,
        createdAt: Date.now() - 1000 * 60 * 12,
        status: "open",
      },
    ],
    swipes: [],
    notices: [
      {
        id: "demo-notice",
        audience: "workers",
        jobId: "demo-sofa",
        text: "Новое дело: Спустить диван · 40 мин",
        createdAt: Date.now(),
      },
    ],
    reads: [],
    reviews: [],
    sessionId: null,
  };
}

function load(): Db {
  const raw = localStorage.getItem(KEY);
  if (!raw) return seed();
  try {
    const parsed = JSON.parse(raw) as Db;
    if (!parsed.reviews || !parsed.users[0]?.login) return seed();
    return parsed;
  } catch {
    return seed();
  }
}

function notice(partial: Omit<Notice, "id" | "createdAt">): Notice {
  return { ...partial, id: uid(), createdAt: Date.now() };
}

type Store = {
  db: Db;
  me: User | null;
  login: (identifier: string, password: string) => Promise<string | null>;
  register: (input: RegisterInput) => Promise<string | null>;
  leave: () => void;
  postJob: (title: string, details: string, scheduledAt: number) => void;
  saveCalendar: (jobId: string) => void;
  seeJob: (jobId: string) => void;
  swipe: (jobId: string, dir: "left" | "right") => void;
  closeJob: (jobId: string, status: "done" | "failed") => void;
  addReview: (jobId: string, targetId: string, score: number, text: string) => void;
  markSeen: () => void;
  deck: Job[];
  myJobs: Job[];
  activeJob: Job | null;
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
  const [db, setDb] = useState<Db>(() => load());

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(db));
  }, [db]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY && event.newValue) {
        setDb(JSON.parse(event.newValue) as Db);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const tick = () => {
      setDb((prev) => {
        const now = Date.now();
        const expired = prev.jobs.filter(
          (job) =>
            job.status === "taken" &&
            job.takenAt != null &&
            now >= job.takenAt + job.minutes * 60_000,
        );
        if (!expired.length) return prev;
        const ids = new Set(expired.map((job) => job.id));
        const extra = expired.flatMap((job) => {
          const worker = prev.users.find((user) => user.id === job.workerId);
          const items = [
            notice({
              audience: "user",
              userId: job.clientId,
              jobId: job.id,
              text: `Время вышло: «${job.title}» не выполнено`,
            }),
          ];
          if (worker) {
            items.push(
              notice({
                audience: "user",
                userId: worker.id,
                jobId: job.id,
                text: `Время вышло: «${job.title}» не выполнено`,
              }),
            );
          }
          return items;
        });
        return {
          ...prev,
          jobs: prev.jobs.map((job) =>
            ids.has(job.id) ? { ...job, status: "failed" } : job,
          ),
          notices: [...extra, ...prev.notices],
        };
      });
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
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
            !db.swipes.some((swipe) => swipe.jobId === job.id && swipe.userId === me.id),
        )
      : [];

    const myJobs = me ? db.jobs.filter((job) => job.clientId === me.id) : [];

    const activeJob = me
      ? (db.jobs.find((job) => job.workerId === me.id && job.status === "taken") ?? null)
      : null;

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
      db.jobs.filter((job) => job.workerId === userId && job.status === "done").length;

    const postedDoneCount = (userId: string) =>
      db.jobs.filter((job) => job.clientId === userId && job.status === "done").length;

    const reviewSlots = (targetId: string) => {
      if (!me || me.id === targetId) return [];
      return db.jobs.filter((job) => {
        const closed = job.status === "done" || job.status === "failed";
        const pair =
          (job.clientId === me.id && job.workerId === targetId) ||
          (job.workerId === me.id && job.clientId === targetId);
        const already = db.reviews.some(
          (review) => review.jobId === job.id && review.authorId === me.id,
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
      activeJob,
      fresh: visibleNotices.filter((item) => !readIds.has(item.id)).length,
      reviewsAbout,
      ratingOf,
      doneCount,
      postedDoneCount,
      reviewSlots,
      login: async (identifier, password) => {
        const key = normalizeLogin(identifier);
        const phone = phoneDigits(identifier);
        const user = db.users.find(
          (item) => item.login === key || (phone.length > 0 && item.phone === phone),
        );
        if (!user) return "Неверный логин или пароль";
        const hash = await hashPassword(user.passwordSalt, password);
        if (hash !== user.passwordHash) return "Неверный логин или пароль";
        setDb((prev) => ({ ...prev, sessionId: user.id }));
        return null;
      },
      register: async (input) => {
        const name = input.name.trim();
        const loginName = normalizeLogin(input.login);
        const phone = phoneDigits(input.phone);
        if (!name || !loginName) return "Заполни имя и логин";
        if (phone.length !== 11) return "Телефон — 11 цифр, с +7";
        if (input.password.length < 6) return "Пароль короче 6 символов";
        if (db.users.some((user) => user.login === loginName)) return "Логин занят";
        if (db.users.some((user) => user.phone === phone)) return "Телефон занят";
        const passwordSalt = uid();
        const passwordHash = await hashPassword(passwordSalt, input.password);
        const user: User = {
          id: uid(),
          name,
          login: loginName,
          phone,
          passwordSalt,
          passwordHash,
        };
        setDb((prev) => ({
          ...prev,
          users: [...prev.users, user],
          sessionId: user.id,
        }));
        return null;
      },
      leave: () => setDb((prev) => ({ ...prev, sessionId: null })),
      saveCalendar: (jobId) => {
        if (!me) return;
        setDb((prev) => ({
          ...prev,
          jobs: prev.jobs.map((item) =>
            item.id === jobId && item.clientId === me.id ? { ...item, inCalendar: true } : item,
          ),
        }));
      },
      seeJob: (jobId) => {
        if (!me) return;
        setDb((prev) => {
          const job = prev.jobs.find((item) => item.id === jobId);
          const views = job?.views ?? [];
          if (!job || job.clientId === me.id || views.includes(me.id)) return prev;
          return {
            ...prev,
            jobs: prev.jobs.map((item) =>
              item.id === jobId ? { ...item, views: [...views, me.id] } : item,
            ),
          };
        });
      },
      postJob: (title, details, scheduledAt) => {
        if (!me) return;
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
        };
        setDb((prev) => ({
          ...prev,
          jobs: [job, ...prev.jobs],
          notices: [
            notice({
              audience: "workers",
              jobId: job.id,
              text: `Новое дело: ${job.title}`,
            }),
            ...prev.notices,
          ],
        }));
      },
      swipe: (jobId, dir) => {
        if (!me) return;
        setDb((prev) => {
          if (prev.swipes.some((swipe) => swipe.jobId === jobId && swipe.userId === me.id)) {
            return prev;
          }
          const swipes = [...prev.swipes, { jobId, userId: me.id, dir }];
          if (dir === "left") return { ...prev, swipes };
          const job = prev.jobs.find((item) => item.id === jobId);
          if (!job || job.status !== "open" || job.clientId === me.id) return { ...prev, swipes };
          return {
            ...prev,
            swipes,
            jobs: prev.jobs.map((item) =>
              item.id === jobId
                ? { ...item, status: "taken" as const, workerId: me.id, takenAt: Date.now() }
                : item,
            ),
            notices: [
              notice({
                audience: "user",
                userId: job.clientId,
                jobId,
                text: `${me.name} берёт «${job.title}»`,
              }),
              ...prev.notices,
            ],
          };
        });
      },
      closeJob: (jobId, status) => {
        if (!me) return;
        setDb((prev) => {
          const job = prev.jobs.find((item) => item.id === jobId);
          if (!job || job.status !== "taken") return prev;
          const worker = job.workerId === me.id;
          const client = job.clientId === me.id;
          if (status === "done" && !worker) return prev;
          if (status === "failed" && !worker && !client) return prev;
          const otherId = worker ? job.clientId : job.workerId;
          const text =
            status === "done"
              ? `${me.name} закончил «${job.title}»`
              : `${me.name} отметил «${job.title}» как невыполненное`;
          return {
            ...prev,
            jobs: prev.jobs.map((item) => (item.id === jobId ? { ...item, status } : item)),
            notices: otherId
              ? [notice({ audience: "user", userId: otherId, jobId, text }), ...prev.notices]
              : prev.notices,
          };
        });
      },
      addReview: (jobId, targetId, score, text) => {
        if (!me) return;
        const clean = text.trim();
        if (!clean || score < 1 || score > 5) return;
        setDb((prev) => {
          const job = prev.jobs.find((item) => item.id === jobId);
          if (!job || (job.status !== "done" && job.status !== "failed")) return prev;
          const pair =
            (job.clientId === me.id && job.workerId === targetId) ||
            (job.workerId === me.id && job.clientId === targetId);
          if (!pair) return prev;
          if (prev.reviews.some((review) => review.jobId === jobId && review.authorId === me.id)) {
            return prev;
          }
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
          return { ...prev, reviews: [review, ...prev.reviews] };
        });
      },
      markSeen: () => {
        if (!me) return;
        setDb((prev) => {
          const mine = prev.notices.filter((item) => {
            if (item.audience === "user") return item.userId === me.id;
            const job = prev.jobs.find((entry) => entry.id === item.jobId);
            return job?.clientId !== me.id;
          });
          const have = new Set(
            prev.reads.filter((mark) => mark.userId === me.id).map((mark) => mark.noticeId),
          );
          const extra = mine
            .filter((item) => !have.has(item.id))
            .map((item) => ({ userId: me.id, noticeId: item.id }));
          if (!extra.length) return prev;
          return { ...prev, reads: [...prev.reads, ...extra] };
        });
      },
    };
  }, [db]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const store = useContext(Ctx);
  if (!store) throw new Error("store");
  return store;
}
