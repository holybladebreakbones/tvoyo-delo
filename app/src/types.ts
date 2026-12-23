export type User = {
  id: string;
  name: string;
  login: string;
  phone: string;
  passwordSalt: string;
  passwordHash: string;
  banned?: boolean;
};

export type JobStatus = "open" | "taken" | "done" | "failed" | "cancelled";

export type Pay = "cash" | "transfer";

export type PayUnit = "hour" | "job";

export type Job = {
  id: string;
  clientId: string;
  title: string;
  details: string;
  minutes: number;
  createdAt: number;
  status: JobStatus;
  spots?: number;
  started?: boolean;
  workerId?: string;
  workerIds?: string[];
  takenAt?: number;
  views?: string[];
  scheduledAt?: number;
  termsOk?: string[];
  pay?: Pay;
  payOk?: string[];
  payAmount?: number;
  payUnit?: PayUnit;
  doneOk?: boolean;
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

export type Message = {
  id: string;
  jobId: string;
  authorId: string;
  withId: string;
  text: string;
  createdAt: number;
  readAt?: number;
  readBy?: string[];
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

export type SupportNote = {
  id: string;
  userId: string;
  text: string;
  createdAt: number;
};

export type SupportMessage = {
  id: string;
  authorId: string;
  fromAdmin: boolean;
  text: string;
  createdAt: number;
};

export type SupportTicket = {
  id: string;
  userId: string;
  closed: boolean;
  createdAt: number;
  updatedAt: number;
  userReadAt?: number;
  adminReadAt?: number;
  messages: SupportMessage[];
};

export type Db = {
  users: User[];
  jobs: Job[];
  swipes: Swipe[];
  notices: Notice[];
  reads: ReadMark[];
  reviews: Review[];
  messages: Message[];
  support: SupportTicket[];
  sessionId: string | null;
};

export type RegisterInput = {
  name: string;
  phone: string;
  password: string;
};
