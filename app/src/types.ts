export type User = {
  id: string;
  name: string;
  login: string;
  phone: string;
  passwordSalt: string;
  passwordHash: string;
};

export type JobStatus = "open" | "taken" | "done" | "failed";

export type Job = {
  id: string;
  clientId: string;
  title: string;
  details: string;
  minutes: number;
  createdAt: number;
  status: JobStatus;
  workerId?: string;
  takenAt?: number;
  views?: string[];
  scheduledAt?: number;
  inCalendar?: boolean;
};

export type Swipe = {
  jobId: string;
  userId: string;
  dir: "left" | "right";
};

export type Notice = {
  id: string;
  audience: "workers" | "user";
  userId?: string;
  jobId: string;
  text: string;
  createdAt: number;
};

export type ReadMark = {
  userId: string;
  noticeId: string;
};

export type Review = {
  id: string;
  jobId: string;
  authorId: string;
  targetId: string;
  outcome: "done" | "failed";
  score: number;
  text: string;
  createdAt: number;
};

export type Db = {
  users: User[];
  jobs: Job[];
  swipes: Swipe[];
  notices: Notice[];
  reads: ReadMark[];
  reviews: Review[];
  sessionId: string | null;
};

export type RegisterInput = {
  name: string;
  login: string;
  phone: string;
  password: string;
};
