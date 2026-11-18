import { useEffect, useRef, useState } from "react";
import { formatPhone, nationalDigits } from "./auth";
import type { Job, User } from "./types";
import { useStore } from "./store";

type Screen = "jobs" | "profile" | "settings";

export default function App() {
  const { me } = useStore();
  const [screen, setScreen] = useState<Screen>("jobs");
  const [profileId, setProfileId] = useState<string | null>(null);
  const [swipeOpen, setSwipeOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);

  useEffect(() => {
    setScreen("jobs");
    setProfileId(null);
    setSwipeOpen(false);
    setPostOpen(false);
  }, [me?.id]);

  const openProfile = (id: string) => {
    setProfileId(id);
    setScreen("profile");
    setSwipeOpen(false);
    setPostOpen(false);
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-ink text-card">
      <div className="flex-1 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-48">
        {!me ? (
          <Auth />
        ) : screen === "profile" && profileId ? (
          <ProfileView
            userId={profileId}
            onBack={() => {
              setScreen("jobs");
              setProfileId(null);
            }}
          />
        ) : screen === "settings" ? (
          <Settings />
        ) : (
          <Jobs onOpenProfile={openProfile} />
        )}
      </div>
      {me ? (
        <TopBar
          screen={screen}
          onJobs={() => {
            setScreen("jobs");
            setProfileId(null);
          }}
          onProfile={() => openProfile(me.id)}
          onSettings={() => {
            setScreen("settings");
            setProfileId(null);
            setSwipeOpen(false);
            setPostOpen(false);
          }}
        />
      ) : null}
      {me && !swipeOpen && !postOpen ? (
        <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-10 mx-auto flex w-full max-w-[430px] flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => setSwipeOpen(true)}
            className="min-w-64 rounded-full bg-moss px-14 py-6 font-display text-4xl font-extrabold leading-none tracking-tight text-ink"
          >
            Сделаю!
          </button>
          <button
            type="button"
            onClick={() => setPostOpen(true)}
            className="min-w-48 rounded-full bg-[#f6c6a0] px-10 py-3.5 font-display text-lg font-extrabold leading-none tracking-tight text-ink"
          >
            Даю дело
          </button>
        </div>
      ) : null}
      {postOpen && me ? <PostSheet onClose={() => setPostOpen(false)} /> : null}
      {swipeOpen && me ? (
        <SwipeSheet onClose={() => setSwipeOpen(false)} onOpenProfile={openProfile} />
      ) : null}
    </div>
  );
}

function TopBar({
  screen,
  onJobs,
  onProfile,
  onSettings,
}: {
  screen: Screen;
  onJobs: () => void;
  onProfile: () => void;
  onSettings: () => void;
}) {
  const { fresh, markSeen } = useStore();
  useEffect(() => {
    if (screen === "jobs" && fresh) markSeen();
  }, [screen, fresh, markSeen]);

  const item = (id: Screen, label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex-1 rounded-2xl px-2 py-2 text-sm font-extrabold ${
        screen === id ? "bg-card text-ink" : "bg-white/5"
      }`}
    >
      {label}
      {id === "jobs" && fresh > 0 && screen !== "jobs" ? (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#c45c4a] px-1 text-xs text-card">
          {fresh}
        </span>
      ) : null}
    </button>
  );

  return (
    <div className="fixed inset-x-0 top-0 z-10 mx-auto flex w-full max-w-[430px] gap-2 bg-ink/90 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 backdrop-blur">
      {item("jobs", "Дела", onJobs)}
      {item("profile", "Профиль", onProfile)}
      {item("settings", "Настройки", onSettings)}
    </div>
  );
}

function Auth() {
  const { login, register } = useStore();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loginName, setLoginName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const message =
      mode === "in"
        ? await login(identifier, password)
        : await register({ name, login: loginName, phone, password });
    setError(message);
  };

  return (
    <main className="flex min-h-[calc(100dvh-32px)] flex-col justify-end pb-8">
      <p className="font-display text-sm tracking-wide text-moss">дело рядом</p>
      <h1 className="mt-3 font-display text-5xl leading-[0.95]">
        Кто-то
        <br />
        уже рядом
      </h1>
      <div className="mt-6 grid grid-cols-2 gap-2">
        <RoleButton active={mode === "in"} onClick={() => setMode("in")} title="Войти" text="Логин или телефон" />
        <RoleButton active={mode === "up"} onClick={() => setMode("up")} title="Регистрация" text="Новый аккаунт" />
      </div>
      {mode === "up" ? (
        <>
          <Field label="Имя" value={name} onChange={setName} />
          <Field label="Логин" value={loginName} onChange={setLoginName} />
          <PhoneField value={phone} onChange={setPhone} />
        </>
      ) : (
        <Field label="Логин или телефон" value={identifier} onChange={setIdentifier} />
      )}
      <Field label="Пароль" value={password} onChange={setPassword} secret />
      {error ? <p className="mt-3 text-sm text-[#c45c4a]">{error}</p> : null}
      <button
        type="button"
        onClick={() => void submit()}
        className="mt-4 rounded-2xl bg-moss px-4 py-4 text-lg font-extrabold text-ink"
      >
        {mode === "in" ? "Войти" : "Создать аккаунт"}
      </button>
      <p className="mt-3 text-sm text-card/40">Демо: lena · lena123</p>
    </main>
  );
}

function Settings() {
  return (
    <section className="pt-16">
      <Header kicker="аккаунт" title="Настройки" />
    </section>
  );
}

function Jobs({ onOpenProfile }: { onOpenProfile: (id: string) => void }) {
  const { activeJob, userById, myJobs, closeJob } = useStore();

  return (
    <section className="pt-16">
      <Header kicker="дела" title="Твои дела" />
      {activeJob ? <ActiveJob job={activeJob} /> : null}
      {myJobs.length ? (
        <ul className="mt-6 space-y-2">
          {myJobs.map((job) => {
            const worker = job.workerId ? userById(job.workerId) : undefined;
            return (
              <li key={job.id} className="rounded-3xl bg-white/5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-extrabold">{job.title}</p>
                  <p className="text-sm text-card/50">{job.scheduledAt ? formatWhen(job.scheduledAt) : ""}</p>
                </div>
                {job.details ? <p className="mt-2 text-sm text-card/70">{job.details}</p> : null}
                <p className="mt-2 text-sm text-card/50">Посмотрели {job.views?.length ?? 0}</p>
                {worker ? (
                  <button type="button" onClick={() => onOpenProfile(worker.id)} className="mt-1 text-sm font-bold text-moss">
                    {worker.name}
                  </button>
                ) : null}
                {job.status === "taken" ? (
                  <button
                    type="button"
                    onClick={() => closeJob(job.id, "failed")}
                    className="mt-3 w-full rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold"
                  >
                    Не выполнено
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function PostSheet({ onClose }: { onClose: () => void }) {
  const { postJob } = useStore();
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [when, setWhen] = useState<number | null>(null);
  const [dateOpen, setDateOpen] = useState(false);

  return (
    <div className="fixed inset-0 z-20 mx-auto flex w-full max-w-[430px] flex-col bg-ink">
      <div className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <p className="font-display text-2xl">Даю дело</p>
        <button type="button" onClick={onClose} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
          Закрыть
        </button>
      </div>
      <form
        className="mt-6 space-y-2 px-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim() || !when) return;
          postJob(title, details, when);
          onClose();
        }}
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Что сделать"
          className="w-full rounded-2xl bg-white/5 px-4 py-4 text-lg outline-none"
        />
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          placeholder="Где и что учесть"
          rows={3}
          className="w-full rounded-2xl bg-white/5 px-4 py-4 outline-none"
        />
        <button
          type="button"
          onClick={() => setDateOpen(true)}
          className="w-full rounded-2xl bg-white/5 px-4 py-4 text-left text-lg transition-transform active:scale-[0.99]"
        >
          {when ? formatWhen(when) : "Когда"}
        </button>
        <button
          type="submit"
          disabled={!title.trim() || !when}
          className="w-full rounded-full bg-[#f6c6a0] py-4 font-extrabold text-ink disabled:opacity-40"
        >
          Опубликовать
        </button>
      </form>
      {dateOpen ? (
        <WhenDialog
          onClose={() => setDateOpen(false)}
          onPick={(value) => {
            setWhen(value);
            setDateOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatWhen(ts: number) {
  const date = new Date(ts);
  const time = date.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(date, new Date())) return `Сегодня, ${time}`;
  const tomorrow = startOfDay(new Date());
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(date, tomorrow)) return `Завтра, ${time}`;
  return `${date.toLocaleDateString("ru", { day: "numeric", month: "long" })}, ${time}`;
}

const dayParts = [
  { id: "morning", label: "Утро", hint: "утром", hour: 9 },
  { id: "day", label: "День", hint: "днём", hour: 14 },
  { id: "evening", label: "Вечер", hint: "вечером", hour: 18 },
  { id: "night", label: "Ночь", hint: "ночью", hour: 21 },
] as const;

function WhenDialog({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (value: number) => void;
}) {
  const [day, setDay] = useState<"today" | "tomorrow">("today");
  const [part, setPart] = useState<(typeof dayParts)[number]["id"]>("evening");
  const chosen = dayParts.find((item) => item.id === part) ?? dayParts[2];
  const phrase = `${day === "today" ? "Сегодня" : "Завтра"} ${chosen.hint}`;

  const confirm = () => {
    const next = day === "today" ? startOfDay(new Date()) : addDays(startOfDay(new Date()), 1);
    next.setHours(chosen.hour, 0, 0, 0);
    onPick(next.getTime());
  };

  return (
    <div className="fixed inset-0 z-30 mx-auto flex w-full max-w-[430px] items-end bg-black/60 p-4">
      <div className="when-pop w-full rounded-3xl bg-ink p-4">
        <div className="flex items-center justify-between">
          <p className="font-display text-xl">Когда</p>
          <button type="button" onClick={onClose} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
            Закрыть
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {(
            [
              ["today", "Сегодня"],
              ["tomorrow", "Завтра"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDay(id)}
              className={`when-choice rounded-2xl px-3 py-3 font-extrabold ${day === id ? "bg-moss text-ink" : "bg-white/10"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {dayParts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPart(item.id)}
              className={`when-choice rounded-2xl px-3 py-4 text-lg font-extrabold ${
                part === item.id ? "bg-card text-ink" : "bg-white/5"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p key={phrase} className="when-swap mt-4 text-center text-card/70">
          {phrase}
        </p>
        <button
          type="button"
          onClick={confirm}
          className="mt-4 w-full rounded-full bg-moss py-4 font-extrabold text-ink transition-transform active:scale-[0.98]"
        >
          Готово
        </button>
      </div>
    </div>
  );
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function ActiveJob({ job }: { job: Job }) {
  const { closeJob } = useStore();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, (job.takenAt ?? now) + job.minutes * 60_000 - now);
  const min = Math.floor(left / 60_000);
  const sec = Math.floor((left % 60_000) / 1000);

  return (
    <div className="mt-4 rounded-3xl border border-moss/40 bg-moss/10 p-4">
      <p className="text-sm text-moss">Сейчас в работе</p>
      <p className="mt-1 text-xl font-extrabold">{job.title}</p>
      <p className="mt-1 font-display text-3xl">
        {String(min).padStart(2, "0")}:{String(sec).padStart(2, "0")}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => closeJob(job.id, "done")} className="flex-1 rounded-2xl bg-card px-4 py-3 font-extrabold text-ink">
          Сделано
        </button>
        <button type="button" onClick={() => closeJob(job.id, "failed")} className="flex-1 rounded-2xl bg-white/10 px-4 py-3 font-bold">
          Не выполнено
        </button>
      </div>
    </div>
  );
}

function SwipeSheet({
  onClose,
  onOpenProfile,
}: {
  onClose: () => void;
  onOpenProfile: (id: string) => void;
}) {
  const { deck, userById, seeJob } = useStore();
  const topId = deck[0]?.id;
  useEffect(() => {
    if (topId) seeJob(topId);
  }, [topId, seeJob]);
  return (
    <div className="fixed inset-0 z-20 mx-auto flex w-full max-w-[430px] flex-col bg-ink px-4 pt-[max(16px,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Делаем</h2>
        <button type="button" onClick={onClose} className="rounded-2xl bg-white/10 px-4 py-2 font-bold">
          Закрыть
        </button>
      </div>
      {deck[0] ? (
        <Deck job={deck[0]} next={deck[1]} client={userById(deck[0].clientId)} onOpenProfile={onOpenProfile} />
      ) : (
        <Empty text="Свободных дел нет." />
      )}
    </div>
  );
}

function Deck({
  job,
  next,
  client,
  onOpenProfile,
}: {
  job: Job;
  next?: Job;
  client?: User;
  onOpenProfile: (id: string) => void;
}) {
  const { swipe } = useStore();
  const [drag, setDrag] = useState(0);
  const [gone, setGone] = useState<"left" | "right" | null>(null);
  const start = useRef(0);
  const dragRef = useRef(0);

  useEffect(() => {
    dragRef.current = 0;
    setDrag(0);
    setGone(null);
  }, [job.id]);

  const fly = (dir: "left" | "right") => {
    setGone(dir);
    window.setTimeout(() => swipe(job.id, dir), 180);
  };

  const release = () => {
    const dx = dragRef.current;
    if (dx > 90) fly("right");
    else if (dx < -90) fly("left");
    else {
      dragRef.current = 0;
      setDrag(0);
    }
  };

  return (
    <div className="relative mt-6 h-[520px]">
      {next ? <article className="absolute inset-x-3 top-3 h-[390px] rounded-[28px] bg-card/70" /> : null}
      <article
        className="absolute inset-x-0 top-0 flex h-[420px] touch-none flex-col rounded-[28px] bg-card p-5 text-ink"
        style={{
          transform: gone
            ? `translateX(${gone === "right" ? 140 : -140}%) rotate(${gone === "right" ? 12 : -12}deg)`
            : `translateX(${drag}px) rotate(${drag / 18}deg)`,
          transition: gone || drag === 0 ? "transform 180ms ease" : "none",
        }}
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          start.current = event.clientX;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const dx = event.clientX - start.current;
          dragRef.current = dx;
          setDrag(dx);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <p
          className="text-sm font-extrabold text-[#1f6b3a]"
          style={{ opacity: Math.min(1, Math.max(0, drag / 90)) }}
        >
          Беру
        </p>
        <button type="button" onClick={() => client && onOpenProfile(client.id)} className="mt-4 text-left text-sm font-bold">
          {client?.name}
        </button>
        <p className="mt-2 text-sm">{job.scheduledAt ? formatWhen(job.scheduledAt) : `${job.minutes} мин`}</p>
        <h2 className="mt-6 font-display text-4xl leading-[1.05]">{job.title}</h2>
        <p className="mt-4 text-base leading-snug text-ink/70">{job.details}</p>
        <p
          className="mt-auto text-right text-sm font-extrabold text-clay"
          style={{ opacity: Math.min(1, Math.max(0, -drag / 90)) }}
        >
          Мимо
        </p>
      </article>
      <div className="absolute inset-x-0 bottom-2 flex justify-center gap-4">
        <button type="button" onClick={() => fly("left")} className="h-16 w-16 rounded-full bg-clay text-2xl text-card" aria-label="Отказаться">
          ←
        </button>
        <button type="button" onClick={() => fly("right")} className="h-16 w-16 rounded-full bg-moss text-2xl text-ink" aria-label="Взять дело">
          →
        </button>
      </div>
    </div>
  );
}

function ProfileView({ userId, onBack }: { userId: string; onBack: () => void }) {
  const { me, userById, reviewsAbout, ratingOf, doneCount, postedDoneCount, reviewSlots, addReview, leave } =
    useStore();
  const user = userById(userId);
  const [score, setScore] = useState(5);
  const [text, setText] = useState("");
  const [jobId, setJobId] = useState("");
  if (!user || !me) return null;
  const mine = user.id === me.id;
  const slots = reviewSlots(user.id);
  const rating = ratingOf(user.id);
  const reviews = reviewsAbout(user.id);
  const chosen = jobId || slots[0]?.id || "";

  return (
    <section className="pt-16">
      {!mine ? (
        <button type="button" onClick={onBack} className="text-sm font-bold text-moss">
          К делам
        </button>
      ) : null}
      <Header kicker="профиль" title={user.name} />
      <dl className="mt-6 grid grid-cols-3 gap-2">
        <Stat label="Рейтинг" value={rating ? rating.toFixed(1) : "—"} />
        <Stat label="Сделано" value={String(doneCount(user.id))} />
        <Stat label="Выполнили" value={String(postedDoneCount(user.id))} />
      </dl>
      {slots.length ? (
        <form
          className="mt-6 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!chosen) return;
            addReview(chosen, user.id, score, text);
            setText("");
          }}
        >
          <p className="text-sm text-card/60">Отзыв после дела</p>
          <select
            value={chosen}
            onChange={(event) => setJobId(event.target.value)}
            className="w-full rounded-2xl bg-white/5 px-4 py-3"
          >
            {slots.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} · {job.status === "done" ? "сделано" : "не выполнено"}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setScore(value)}
                className={`h-10 flex-1 rounded-xl font-extrabold ${score === value ? "bg-moss text-ink" : "bg-white/10"}`}
              >
                {value}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Как прошло"
            rows={3}
            className="w-full rounded-2xl bg-white/5 px-4 py-3 outline-none"
          />
          <button type="submit" className="w-full rounded-2xl bg-card py-3 font-extrabold text-ink">
            Оставить отзыв
          </button>
        </form>
      ) : null}
      <ul className="mt-6 space-y-2">
        {reviews.map((review) => (
          <li key={review.id} className="rounded-3xl bg-white/5 p-4">
            <p className="text-sm text-card/50">
              {userById(review.authorId)?.name} · {review.outcome === "done" ? "сделано" : "не выполнено"} · {review.score}
            </p>
            <p className="mt-1">{review.text}</p>
          </li>
        ))}
        {!reviews.length ? <Empty text="Отзывов пока нет." /> : null}
      </ul>
      {mine ? (
        <button type="button" onClick={leave} className="mt-6 w-full rounded-2xl bg-white/5 py-4 font-bold">
          Выйти
        </button>
      ) : null}
    </section>
  );
}

function caretAfterDigits(formatted: string, count: number) {
  let seen = 0;
  let passedCountry = false;
  for (let i = 0; i < formatted.length; i++) {
    if (!/\d/.test(formatted[i])) continue;
    if (!passedCountry) {
      passedCountry = true;
      continue;
    }
    seen += 1;
    if (seen === count) return i + 1;
  }
  return formatted.length;
}

function PhoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const shown = formatPhone(value);

  return (
    <label className="mt-3 block text-sm text-card/60">
      Телефон
      <input
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        aria-label="Телефон"
        value={shown}
        onChange={(event) => {
          const el = event.target;
          const before = nationalDigits(el.value.slice(0, el.selectionStart ?? el.value.length)).length;
          const next = formatPhone(el.value);
          onChange(next);
          requestAnimationFrame(() => {
            const pos = caretAfterDigits(next, before);
            el.setSelectionRange(pos, pos);
          });
        }}
        className="mt-2 w-full rounded-2xl border border-card/15 bg-white/5 px-4 py-4 text-lg text-card outline-none"
      />
    </label>
  );
}

function Field({
  label,
  value,
  onChange,
  secret,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  secret?: boolean;
}) {
  return (
    <label className="mt-3 block text-sm text-card/60">
      {label}
      <input
        type={secret ? "password" : "text"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-2xl border border-card/15 bg-white/5 px-4 py-4 text-lg text-card outline-none"
      />
    </label>
  );
}

function RoleButton({
  active,
  onClick,
  title,
  text,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl px-3 py-4 text-left ${active ? "bg-card text-ink" : "bg-white/5 text-card"}`}
    >
      <span className="block font-extrabold">{title}</span>
      <span className={`mt-1 block text-sm ${active ? "text-ink/60" : "text-card/50"}`}>{text}</span>
    </button>
  );
}

function Header({ kicker, title }: { kicker: string; title: string }) {
  return (
    <header>
      <p className="text-sm font-bold tracking-wide text-moss">{kicker}</p>
      <h1 className="mt-1 font-display text-3xl leading-tight">{title}</h1>
    </header>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-white/5 p-3">
      <dt className="text-xs text-card/50">{label}</dt>
      <dd className="mt-1 text-2xl font-extrabold">{value}</dd>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mt-8 text-card/60">{text}</p>;
}
