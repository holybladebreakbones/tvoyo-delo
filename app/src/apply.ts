import type { Db, Job, Message, Notice, Review, User } from "./types";

export const GROUP = "all";

export function spotsOf(job: { spots?: number }) {
  const n = Math.round(job.spots ?? 1);
  if (!Number.isFinite(n)) return 1;
  return Math.min(5, Math.max(1, n));
}

export function crewOf(job: { workerId?: string; workerIds?: string[] }) {
  if (job.workerIds?.length) return job.workerIds;
  return job.workerId ? [job.workerId] : [];
}

export function canFinish(job: { takenAt?: number }, now = Date.now()) {
  if (!job.takenAt) return false;
  return now - job.takenAt >= 60 * 60 * 1000;
}

export function messageInChannel(
  message: { jobId: string; withId?: string },
  jobId: string,
  withId: string,
  job: { workerId?: string; workerIds?: string[] },
) {
  if (message.jobId !== jobId) return false;
  if (withId === GROUP) {
    if (message.withId === GROUP) return true;
    const crew = crewOf(job);
    return crew.length === 1 && (message.withId === crew[0] || !message.withId);
  }
  return message.withId === withId || (!message.withId && withId === job.workerId);
}

export function readByUser(message: { readBy?: string[]; readAt?: number }, userId: string) {
  if (message.readBy?.includes(userId)) return true;
  if (!message.readBy?.length && message.readAt) return true;
  return false;
}

export function unreadFor(
  messages: { jobId: string; authorId: string; withId?: string; readBy?: string[]; readAt?: number }[],
  userId: string,
  job: { id: string; workerId?: string; workerIds?: string[] },
  withId: string,
) {
  return messages.filter(
    (message) =>
      messageInChannel(message, job.id, withId, job) && message.authorId !== userId && !readByUser(message, userId),
  ).length;
}

export function seenByAll(
  message: { authorId: string; readBy?: string[]; readAt?: number },
  audience: string[],
) {
  const want = audience.filter((id) => id !== message.authorId);
  if (!want.length) return false;
  const readBy = message.readBy ?? [];
  if (want.every((id) => readBy.includes(id))) return true;
  return !!message.readAt && readBy.length === 0;
}

export type Shared = Omit<Db, "sessionId">;

export type Op =
  | { id: string; type: "register"; user: User }
  | { id: string; type: "post"; job: Job; notice: Notice }
  | { id: string; type: "see"; jobId: string; userId: string }
  | { id: string; type: "swipe"; jobId: string; userId: string; name: string; dir: "left" | "right"; noticeId: string }
  | { id: string; type: "pick"; jobId: string; userId: string; name: string; workerId: string; noticeId: string }
  | { id: string; type: "unpick"; jobId: string; userId: string; name: string; workerId: string; noticeId: string }
  | { id: string; type: "start"; jobId: string; userId: string; name: string; noticeId: string }
  | { id: string; type: "confirm"; jobId: string; userId: string; name: string; noticeId: string }
  | { id: string; type: "close"; jobId: string; userId: string; name: string; status: "done" | "failed"; noticeId: string }
  | { id: string; type: "cancel"; jobId: string; userId: string; name: string; noticeId: string }
  | { id: string; type: "message"; message: Message; notice: Notice | Notice[] | null }
  | { id: string; type: "receipt"; jobId: string; withId: string; userId: string; at: number }
  | { id: string; type: "review"; review: Review }
  | { id: string; type: "read"; userId: string; noticeIds: string[] };

export function normalizeShared(db: Shared): Shared {
  let changed = false;
  const jobs = db.jobs.map((job) => {
    const spots = spotsOf(job);
    const crew = crewOf(job);
    if (job.status === "taken" && crew.length < spots) {
      changed = true;
      return { ...job, status: "open" as const, spots, workerIds: crew, workerId: crew[0] };
    }
    return job;
  });
  return changed ? { ...db, jobs } : db;
}

export function seedShared(): Shared {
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
    messages: [],
  };
}

export function applyOp(db: Shared, op: Op): Shared {
  if (op.type === "register") {
    if (db.users.some((user) => user.id === op.user.id || user.login === op.user.login || user.phone === op.user.phone)) {
      return db;
    }
    return { ...db, users: [...db.users, op.user] };
  }
  if (op.type === "post") {
    if (db.jobs.some((job) => job.id === op.job.id)) return db;
    const job = { ...op.job, spots: spotsOf(op.job) };
    return { ...db, jobs: [job, ...db.jobs], notices: [op.notice, ...db.notices] };
  }
  if (op.type === "see") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    const views = job?.views ?? [];
    if (!job || job.clientId === op.userId || views.includes(op.userId)) return db;
    return {
      ...db,
      jobs: db.jobs.map((item) => (item.id === op.jobId ? { ...item, views: [...views, op.userId] } : item)),
    };
  }
  if (op.type === "swipe") {
    const prev = db.swipes.find((swipe) => swipe.jobId === op.jobId && swipe.userId === op.userId);
    if (op.dir === "left") {
      if (!prev) return db;
      return { ...db, swipes: db.swipes.filter((swipe) => swipe !== prev) };
    }
    if (prev?.dir === "right") return db;
    const swipes = [
      ...db.swipes.filter((swipe) => swipe.jobId !== op.jobId || swipe.userId !== op.userId),
      { jobId: op.jobId, userId: op.userId, dir: op.dir },
    ];
    const job = db.jobs.find((item) => item.id === op.jobId);
    if (!job || job.status !== "open" || job.clientId === op.userId) return { ...db, swipes };
    return {
      ...db,
      swipes,
      notices: [
        {
          id: op.noticeId,
          audience: "user",
          userId: job.clientId,
          jobId: op.jobId,
          text: `${op.name} хочет взять «${job.title}»`,
          createdAt: Date.now(),
        },
        ...db.notices,
      ],
    };
  }
  if (op.type === "pick") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    const asked = db.swipes.some((swipe) => swipe.jobId === op.jobId && swipe.userId === op.workerId && swipe.dir === "right");
    const crew = job ? crewOf(job) : [];
    const spots = job ? spotsOf(job) : 1;
    const recruiting = !!job && (job.status === "open" || (job.status === "taken" && !!job.started && !job.doneOk));
    if (!job || !recruiting || job.clientId !== op.userId || !asked) return db;
    if (crew.includes(op.workerId) || crew.length >= spots) return db;
    const next = [...crew, op.workerId];
    const full = next.length >= spots;
    const others = full
      ? db.swipes
          .filter((swipe) => swipe.jobId === job.id && swipe.dir === "right" && !next.includes(swipe.userId))
          .map((swipe) => swipe.userId)
      : [];
    const notices: Notice[] = [
      {
        id: op.noticeId,
        audience: "user",
        userId: op.workerId,
        jobId: job.id,
        text: `${op.name} выбрал вас на «${job.title}»`,
        createdAt: Date.now(),
      },
      ...others.map((userId) => ({
        id: `${op.noticeId}-${userId}`,
        audience: "user" as const,
        userId,
        jobId: job.id,
        text: `По делу «${job.title}» выбрали другого`,
        createdAt: Date.now(),
      })),
    ];
    return {
      ...db,
      jobs: db.jobs.map((item) =>
        item.id === job.id
          ? {
              ...item,
              workerIds: next,
              workerId: next[0],
              status: full ? ("taken" as const) : item.status,
              takenAt: full ? Date.now() : item.takenAt,
            }
          : item,
      ),
      notices: [...notices, ...db.notices],
    };
  }
  if (op.type === "unpick") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    const crew = job ? crewOf(job) : [];
    if (!job || job.clientId !== op.userId || (job.status !== "open" && job.status !== "taken") || job.doneOk) return db;
    if (!crew.includes(op.workerId)) return db;
    const next = crew.filter((id) => id !== op.workerId);
    const stay = !!job.started && next.length > 0;
    return {
      ...db,
      jobs: db.jobs.map((item) =>
        item.id === job.id
          ? {
              ...item,
              workerIds: next,
              workerId: next[0],
              started: stay,
              status: stay ? ("taken" as const) : ("open" as const),
              takenAt: stay ? item.takenAt : undefined,
            }
          : item,
      ),
      notices: [
        {
          id: op.noticeId,
          audience: "user",
          userId: op.workerId,
          jobId: job.id,
          text: `${op.name} снял вас с «${job.title}»`,
          createdAt: Date.now(),
        },
        ...db.notices,
      ],
    };
  }
  if (op.type === "start") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    const crew = job ? crewOf(job) : [];
    const spots = job ? spotsOf(job) : 1;
    if (!job || job.clientId !== op.userId || job.status !== "open" || !crew.length || crew.length >= spots) return db;
    const others = db.swipes
      .filter((swipe) => swipe.jobId === job.id && swipe.dir === "right" && !crew.includes(swipe.userId))
      .map((swipe) => swipe.userId);
    return {
      ...db,
      jobs: db.jobs.map((item) =>
        item.id === job.id ? { ...item, started: true, status: "taken" as const, takenAt: Date.now() } : item,
      ),
      notices: [
        ...crew.map((userId) => ({
          id: `${op.noticeId}-${userId}`,
          audience: "user" as const,
          userId,
          jobId: job.id,
          text: `${op.name} начал «${job.title}»`,
          createdAt: Date.now(),
        })),
        ...others.map((userId) => ({
          id: `${op.noticeId}-wait-${userId}`,
          audience: "user" as const,
          userId,
          jobId: job.id,
          text: `По делу «${job.title}» набор закрыт`,
          createdAt: Date.now(),
        })),
        ...db.notices,
      ],
    };
  }
  if (op.type === "confirm") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    if (!job || job.status !== "taken" || job.clientId !== op.userId || job.doneOk || !canFinish(job)) return db;
    return {
      ...db,
      jobs: db.jobs.map((item) => (item.id === job.id ? { ...item, doneOk: true, status: "done" } : item)),
      notices: crewOf(job).length
        ? [
            ...crewOf(job).map((userId) => ({
              id: `${op.noticeId}-${userId}`,
              audience: "user" as const,
              userId,
              jobId: job.id,
              text: `${op.name} подтвердил выполнение «${job.title}»`,
              createdAt: Date.now(),
            })),
            ...db.notices,
          ]
        : db.notices,
    };
  }
  if (op.type === "close") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    if (!job || job.status !== "taken") return db;
    const crew = crewOf(job);
    const worker = crew.includes(op.userId);
    const client = job.clientId === op.userId;
    if (op.status === "done") return db;
    if (op.status === "failed" && (!client || !canFinish(job))) return db;
    const others = worker ? [job.clientId] : crew;
    return {
      ...db,
      jobs: db.jobs.map((item) => (item.id === op.jobId ? { ...item, status: "failed" as const } : item)),
      notices: others.length
        ? [
            ...others.map((userId) => ({
              id: `${op.noticeId}-${userId}`,
              audience: "user" as const,
              userId,
              jobId: op.jobId,
              text: `${op.name} отметил «${job.title}» как невыполненное`,
              createdAt: Date.now(),
            })),
            ...db.notices,
          ]
        : db.notices,
    };
  }
  if (op.type === "cancel") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    if (!job || job.clientId !== op.userId) return db;
    if (job.status !== "open" && job.status !== "taken") return db;
    const crew = crewOf(job);
    const waiting = db.swipes
      .filter((swipe) => swipe.jobId === job.id && swipe.dir === "right" && !crew.includes(swipe.userId))
      .map((swipe) => swipe.userId);
    const told = [...crew, ...waiting];
    return {
      ...db,
      jobs: db.jobs.map((item) => (item.id === op.jobId ? { ...item, status: "cancelled" as const } : item)),
      notices: told.length
        ? [
            ...told.map((userId) => ({
              id: `${op.noticeId}-${userId}`,
              audience: "user" as const,
              userId,
              jobId: op.jobId,
              text: crew.includes(userId)
                ? `${op.name} отменил «${job.title}»`
                : `По делу «${job.title}» отказано`,
              createdAt: Date.now(),
            })),
            ...db.notices,
          ]
        : db.notices,
    };
  }
  if (op.type === "message") {
    if (db.messages.some((message) => message.id === op.message.id)) return db;
    const job = db.jobs.find((item) => item.id === op.message.jobId);
    if (!job || (job.status !== "open" && job.status !== "taken")) return db;
    if (op.message.withId === GROUP) {
      const crew = crewOf(job);
      const members = [job.clientId, ...crew];
      if (!crew.length || !members.includes(op.message.authorId)) return db;
      const notices = op.notice == null ? [] : Array.isArray(op.notice) ? op.notice : [op.notice];
      return { ...db, messages: [...db.messages, op.message], notices: [...notices, ...db.notices] };
    }
    const person = op.message.withId;
    const asked =
      !!person &&
      (job.workerId === person ||
        db.swipes.some((swipe) => swipe.jobId === job.id && swipe.userId === person && swipe.dir === "right"));
    if (!asked) return db;
    if (job.status === "taken" && job.workerId !== person && !crewOf(job).includes(person)) return db;
    if (op.message.authorId !== job.clientId && op.message.authorId !== person) return db;
    const notices = op.notice == null ? [] : Array.isArray(op.notice) ? op.notice : [op.notice];
    return {
      ...db,
      messages: [...db.messages, op.message],
      notices: [...notices, ...db.notices],
    };
  }
  if (op.type === "receipt") {
    const job = db.jobs.find((item) => item.id === op.jobId);
    const crew = job ? crewOf(job) : [];
    const inGroup = op.withId === GROUP && !!job && (job.clientId === op.userId || crew.includes(op.userId));
    if (!job || (!inGroup && op.userId !== job.clientId && op.userId !== op.withId)) return db;
    let changed = false;
    const messages = db.messages.map((message) => {
      if (!messageInChannel(message, op.jobId, op.withId, job)) return message;
      if (message.authorId === op.userId) return message;
      const readBy = message.readBy ?? [];
      if (readBy.includes(op.userId)) return message;
      changed = true;
      const next = [...readBy, op.userId];
      const audience = op.withId === GROUP ? [job.clientId, ...crew] : [job.clientId, op.withId].filter(Boolean);
      const want = audience.filter((id) => id !== message.authorId);
      const allRead = want.length > 0 && want.every((id) => next.includes(id));
      return { ...message, readBy: next, readAt: allRead ? op.at : message.readAt };
    });
    if (!changed) return db;
    return { ...db, messages };
  }
  if (op.type === "review") {
    if (db.reviews.some((review) => review.id === op.review.id || (review.jobId === op.review.jobId && review.authorId === op.review.authorId && review.targetId === op.review.targetId))) {
      return db;
    }
    const job = db.jobs.find((item) => item.id === op.review.jobId);
    if (!job || (job.status !== "done" && job.status !== "failed")) return db;
    const crew = crewOf(job);
    const pair =
      (job.clientId === op.review.authorId && crew.includes(op.review.targetId)) ||
      (crew.includes(op.review.authorId) && job.clientId === op.review.targetId);
    if (!pair) return db;
    return { ...db, reviews: [op.review, ...db.reviews] };
  }
  if (op.type !== "read") return db;
  const have = new Set(db.reads.filter((mark) => mark.userId === op.userId).map((mark) => mark.noticeId));
  const extra = op.noticeIds.filter((noticeId) => !have.has(noticeId)).map((noticeId) => ({ userId: op.userId, noticeId }));
  if (!extra.length) return db;
  return { ...db, reads: [...db.reads, ...extra] };
}
