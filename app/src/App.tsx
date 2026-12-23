import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ADMIN_PHONE, isAdmin } from "./admin";
import { formatPhone, nationalDigits } from "./auth";
import { canFinish, crewOf, GROUP, seenByAll, spotsOf, unreadFor } from "./apply";
import type { Job, PayUnit, User } from "./types";
import { useStore } from "./store";

type Screen = "jobs" | "profile" | "settings";
type Theme = "dark" | "light";

const ThemeCtx = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({
  theme: "dark",
  setTheme: () => {},
});

function useTheme() {
  return useContext(ThemeCtx);
}

function useLeave(done: () => void, ms: number) {
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(done);
  doneRef.current = done;
  const close = () => {
    if (leaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      doneRef.current();
      return;
    }
    setLeaving(true);
  };
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => doneRef.current(), ms);
    return () => window.clearTimeout(id);
  }, [leaving, ms]);
  return { leaving, close };
}

export default function App() {
  const { me } = useStore();
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem("delo-theme") === "light" ? "light" : "dark",
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("delo-theme", theme);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? "#f7f4ec" : "#10140f");
  }, [theme]);
  const [screen, setScreen] = useState<Screen>("jobs");
  const [profileId, setProfileId] = useState<string | null>(null);
  const [swipeOpen, setSwipeOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [toast, setToast] = useState<"Опубликовано!" | null>(null);

  useEffect(() => {
    setScreen("jobs");
    setProfileId(null);
    setSwipeOpen(false);
    setPostOpen(false);
    setToast(null);
  }, [me?.id]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 1400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const openProfile = (id: string) => {
    setProfileId(id);
    setScreen("profile");
    setSwipeOpen(false);
    setPostOpen(false);
  };

  return (
    <ThemeCtx.Provider value={{ theme, setTheme }}>
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-ink text-card">
      <div className={`flex min-h-0 flex-1 flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] ${me ? (isAdmin(me) || me.banned ? "pb-10" : screen === "jobs" ? "pb-96" : "pb-28") : "justify-end pb-[max(24px,env(safe-area-inset-bottom))]"}`}>
        <div key={!me ? "auth" : isAdmin(me) ? "admin" : me.banned ? "banned" : screen === "profile" ? profileId : screen} className="soft-in">
        {!me ? (
          <Auth />
        ) : isAdmin(me) ? (
          <AdminCabinet />
        ) : me.banned ? (
          <BannedScreen />
        ) : screen === "profile" && profileId ? (
          <ProfileView
            userId={profileId}
            onOpenProfile={openProfile}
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
      </div>
      {me && !isAdmin(me) && !me.banned ? (
        <TopBar
          screen={screen}
          onJobs={() => {
            setScreen("jobs");
            setProfileId(null);
          }}
          onProfile={() => {
            setSwipeOpen(false);
            setPostOpen(false);
            openProfile(me.id);
          }}
          onSettings={() => {
            setScreen("settings");
            setProfileId(null);
            setSwipeOpen(false);
            setPostOpen(false);
          }}
        />
      ) : null}
      {me && !isAdmin(me) && !me.banned && !swipeOpen && !postOpen ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-10 mx-auto flex w-full max-w-[430px] flex-col items-center gap-4 px-4">
          <TestAccounts />
          {screen === "jobs" ? (
            <>
              <button
                type="button"
                onClick={() => setSwipeOpen(true)}
                className="pointer-events-auto min-w-64 rounded-full bg-moss px-14 py-6 font-display text-4xl font-extrabold leading-none tracking-tight text-ink transition-transform duration-150 active:scale-[0.98]"
              >
                Сделаю!
              </button>
              <button
                type="button"
                onClick={() => setPostOpen(true)}
                className="pointer-events-auto min-w-48 rounded-full bg-[#f6c6a0] px-10 py-3.5 font-display text-lg font-extrabold leading-none tracking-tight text-ink transition-transform duration-150 active:scale-[0.98]"
              >
                Даю дело
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {postOpen && me && !isAdmin(me) && !me.banned ? (
        <PostSheet
          onClose={() => setPostOpen(false)}
          onPosted={() => setToast("Опубликовано!")}
        />
      ) : null}
      {toast ? (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center px-6">
          <p
            className="pop-card rounded-3xl bg-moss px-8 py-5 font-display text-2xl font-extrabold text-ink shadow-lg"
          >
            {toast}
          </p>
        </div>
      ) : null}
      {swipeOpen && me && !isAdmin(me) && !me.banned ? (
        <SwipeSheet onClose={() => setSwipeOpen(false)} onOpenProfile={openProfile} />
      ) : null}
    </div>
    </ThemeCtx.Provider>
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
  const { db, me, fresh, markSeen } = useStore();
  const supportAlert = supportUnread(db, me?.id);
  useEffect(() => {
    if (screen === "jobs" && fresh) markSeen();
  }, [screen, fresh, markSeen]);

  const item = (id: Screen, label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex-1 rounded-2xl px-2 py-2 text-sm font-extrabold transition-colors duration-150 ${
        screen === id ? "bg-card text-ink" : "bg-white/5"
      }`}
    >
      {label}
      {id === "jobs" && fresh > 0 && screen !== "jobs" ? (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#c45c4a] px-1 text-xs text-card">
          {fresh}
        </span>
      ) : null}
      {id === "settings" && supportAlert ? <SupportAlert /> : null}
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

const TEST_KEY = "delo-test-logins";
const TEST_NAMES = ["Марк", "Соня", "Илья", "Нина", "Глеб", "Ася", "Тимур", "Кира", "Лев", "Майя"];
const TEST_PASSWORD = "test1234";
const CREATOR_PASSWORD = "1488";

function readTestLogins() {
  try {
    const parsed = JSON.parse(localStorage.getItem(TEST_KEY) ?? "[]") as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function TestAccounts() {
  const { db, me, login, register } = useStore();
  const [logins, setLogins] = useState(readTestLogins);
  const [busy, setBusy] = useState(false);

  const accounts = db.users.filter((user) => logins.includes(user.login) || logins.includes(user.phone));

  const create = async () => {
    setBusy(true);
    const name = TEST_NAMES[Math.floor(Math.random() * TEST_NAMES.length)];
    const phone = `79${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    const error = await register({ name, phone, password: TEST_PASSWORD });
    setBusy(false);
    if (error) return;
    const next = [...readTestLogins().filter((item) => item !== phone), phone];
    localStorage.setItem(TEST_KEY, JSON.stringify(next));
    setLogins(next);
  };

  return (
    <div className="pointer-events-none mt-4 w-full rounded-2xl bg-white/5 p-2">
      <div className="flex items-center gap-2">
        <p className="px-1 text-xs text-card/50">тест</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void create()}
          className="pointer-events-auto rounded-xl bg-[#f6c6a0] px-3 py-2 text-sm font-extrabold text-ink disabled:opacity-50"
        >
          Новый аккаунт
        </button>
        <button
          type="button"
          onClick={() => void login(ADMIN_PHONE, CREATOR_PASSWORD)}
          className={`pointer-events-auto rounded-xl px-3 py-2 text-sm font-extrabold ${
            isAdmin(me) ? "bg-moss text-ink" : "bg-white/10"
          }`}
        >
          Создатель
        </button>
      </div>
      {accounts.length ? (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {accounts.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => void login(user.phone, TEST_PASSWORD)}
              className={`pointer-events-auto shrink-0 rounded-xl px-3 py-2 text-sm font-bold ${
                me?.id === user.id ? "bg-moss text-ink" : "bg-white/10"
              }`}
            >
              {user.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Auth() {
  const { login, register } = useStore();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const message =
      mode === "in" ? await login(phone, password) : await register({ name, phone, password });
    setError(message);
  };

  return (
    <main className="flex flex-col">
      <p className="font-display text-sm tracking-wide text-moss">дело рядом</p>
      <h1 className="mt-3 font-display text-5xl leading-[0.95]">
        Кто-то
        <br />
        уже рядом
      </h1>
      <div className="mt-6 grid grid-cols-2 gap-2">
        <RoleButton active={mode === "in"} onClick={() => setMode("in")} title="Войти" text="Телефон и пароль" />
        <RoleButton active={mode === "up"} onClick={() => setMode("up")} title="Регистрация" text="Новый аккаунт" />
      </div>
      {mode === "up" ? <Field label="Имя" value={name} onChange={setName} /> : null}
      <PhoneField value={phone} onChange={setPhone} />
      <Field label="Пароль" value={password} onChange={setPassword} secret />
      {error ? <p className="mt-3 text-sm text-[#c45c4a]">{error}</p> : null}
      <button
        type="button"
        onClick={() => void submit()}
        className="mt-4 rounded-2xl bg-moss px-4 py-4 text-lg font-extrabold text-ink"
      >
        {mode === "in" ? "Войти" : "Создать аккаунт"}
      </button>
      <p className="mt-3 text-sm text-card/40">Демо: +7 (900) 000-00-01 · 1234</p>
      <TestAccounts />
    </main>
  );
}

function SupportChatSheet({
  ticketId,
  onClose,
}: {
  ticketId?: string | null;
  onClose: () => void;
}) {
  const { db, me, sendSupport, replySupport, closeSupport, markSupportRead } = useStore();
  const [text, setText] = useState("");
  const [closeOpen, setCloseOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const markUserRead = useRef(markSupportRead);
  markUserRead.current = markSupportRead;
  const admin = isAdmin(me);
  const ticket = admin
    ? (db.support ?? []).find((item) => item.id === ticketId) ?? null
    : (db.support ?? []).find((item) => item.userId === me?.id) ?? null;
  const other = admin ? db.users.find((user) => user.id === ticket?.userId) : null;
  const messages = [...(ticket?.messages ?? [])].sort((a, b) => a.createdAt - b.createdAt);
  const { leaving, close } = useLeave(onClose, 200);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  useEffect(() => {
    if (!admin) markUserRead.current();
  }, [admin, messages.length]);

  const locked = !!ticket?.closed;
  const submit = (value = text) => {
    if (locked) return;
    const clean = value.trim();
    if (!clean) return;
    if (admin) {
      if (!ticket) return;
      replySupport(ticket.id, clean);
    } else {
      sendSupport(clean);
    }
    setText("");
  };

  return (
    <div className={`pop-sheet fixed inset-0 z-30 mx-auto flex w-full max-w-[430px] flex-col bg-ink ${leaving ? "pop-out" : ""}`}>
      <div className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <div>
          <p className="font-display text-2xl">{admin ? (other?.name ?? "Чат") : "Поддержка"}</p>
          <p className="text-sm text-card/50">{admin ? "Поддержка" : "Чат с поддержкой"}</p>
        </div>
        <div className="flex gap-2">
          {admin && ticket && !ticket.closed ? (
            <button type="button" onClick={() => setCloseOpen(true)} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
              Закрыть обращение
            </button>
          ) : null}
          <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
            Закрыть
          </button>
        </div>
      </div>
      <div className="mt-4 flex-1 space-y-2 overflow-y-auto px-4 pb-4">
        {messages.length ? (
          messages.map((message) => {
            const mine = admin ? message.fromAdmin : !message.fromAdmin;
            return (
              <div
                key={message.id}
                className={`max-w-[80%] rounded-2xl px-3 py-2 ${mine ? "ml-auto bg-moss text-ink" : "bg-white/10"}`}
              >
                <p className="whitespace-pre-wrap break-words">{message.text}</p>
                <p className={`mt-1 flex items-center justify-end gap-1 text-xs leading-none ${mine ? "text-ink/60" : "text-card/45"}`}>
                  <time dateTime={new Date(message.createdAt).toISOString()}>{formatClock(message.createdAt)}</time>
                </p>
              </div>
            );
          })
        ) : (
          <p className="text-card/50">Напишите сообщение.</p>
        )}
        {locked ? <p className="pt-2 text-center text-sm font-bold text-card/70">Обращение закрыто</p> : null}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 px-4 pb-[max(16px,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          if (locked) return;
          const field = event.currentTarget.elements.namedItem("support-text");
          const value = field instanceof HTMLInputElement ? field.value : text;
          submit(value);
        }}
      >
        <input
          name="support-text"
          value={locked ? "" : text}
          disabled={locked}
          onChange={(event) => setText(event.target.value)}
          placeholder={locked ? "Обращение закрыто" : "Сообщение"}
          className="min-w-0 flex-1 rounded-2xl bg-white/5 px-4 py-4 outline-none disabled:opacity-50"
        />
        <button type="submit" disabled={locked} className="rounded-2xl bg-moss px-4 py-4 font-extrabold text-ink disabled:opacity-40">
          Ок
        </button>
      </form>
      {closeOpen && ticket ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-ink/70 px-6">
          <div className="w-full max-w-[360px] rounded-3xl bg-card p-5 text-ink">
            <p className="font-display text-2xl">Закрыть обращение?</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setCloseOpen(false)} className="rounded-2xl bg-ink/10 py-3 font-bold">
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  closeSupport(ticket.id);
                  setCloseOpen(false);
                }}
                className="rounded-2xl bg-moss py-3 font-extrabold"
              >
                Подтвердить
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BannedScreen() {
  const { db, me, leave } = useStore();
  const [chatOpen, setChatOpen] = useState(true);
  const unread = supportUnread(db, me?.id);
  return (
    <section>
      <p className="font-display text-sm tracking-wide text-moss">доступ</p>
      <h1 className="mt-3 font-display text-4xl leading-[0.95]">Блокировка</h1>
      <p className="mt-6 text-lg">Вы получили блокировку, обратитесь в поддержку.</p>
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        className="relative mt-6 w-full rounded-2xl bg-moss py-4 font-extrabold text-ink"
      >
        Поддержка
        {unread && !chatOpen ? <SupportAlert /> : null}
      </button>
      <button type="button" onClick={leave} className="mt-3 w-full rounded-2xl bg-white/5 py-4 font-bold">
        Выйти
      </button>
      {chatOpen ? <SupportChatSheet onClose={() => setChatOpen(false)} /> : null}
    </section>
  );
}

function AdminCabinet() {
  const { db, leave, banUser, resetAll } = useStore();
  const [tab, setTab] = useState<"people" | "support" | "archive">("people");
  const [query, setQuery] = useState("");
  const [pendingBan, setPendingBan] = useState<{ id: string; name: string; banned: boolean } | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const people = db.users.filter((user) => !isAdmin(user));
  const needle = query.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const users = people.filter((user) => {
    if (!needle) return true;
    return (
      user.name.toLowerCase().includes(needle) ||
      user.login.toLowerCase().includes(needle) ||
      (digits.length > 0 && user.phone.includes(digits))
    );
  });
  const tickets = [...(db.support ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const openTickets = tickets.filter((ticket) => !ticket.closed);
  const archivedTickets = tickets.filter((ticket) => ticket.closed);
  const visibleTickets = tab === "archive" ? archivedTickets : openTickets;

  return (
    <section>
      <p className="font-display text-sm tracking-wide text-moss">создатель</p>
      <h1 className="mt-3 font-display text-4xl leading-[0.95]">Кабинет</h1>
      <div className="mt-6 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setTab("people")}
          className={`rounded-2xl px-2 py-3 text-sm font-extrabold ${tab === "people" ? "bg-moss text-ink" : "bg-white/5"}`}
        >
          Люди
        </button>
        <button
          type="button"
          onClick={() => setTab("support")}
          className={`rounded-2xl px-2 py-3 text-sm font-extrabold ${tab === "support" ? "bg-moss text-ink" : "bg-white/5"}`}
        >
          Поддержка
        </button>
        <button
          type="button"
          onClick={() => setTab("archive")}
          className={`rounded-2xl px-2 py-3 text-sm font-extrabold ${tab === "archive" ? "bg-moss text-ink" : "bg-white/5"}`}
        >
          Архив
        </button>
      </div>
      {tab === "people" ? (
        <>
          <p className="mt-6 text-sm text-card/60">Пользователей</p>
          <p className="mt-1 font-display text-5xl">{people.length}</p>
          <label className="mt-6 block">
            <span className="text-sm text-card/60">Поиск</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Имя или телефон"
              className="mt-2 w-full rounded-2xl bg-white/5 px-4 py-3 text-card outline-none"
            />
          </label>
          <ul className="mt-4 flex flex-col gap-2">
            {users.map((user) => (
              <li key={user.id} className="rounded-2xl bg-white/5 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold">{user.name}</p>
                    <p className="mt-1 text-sm text-card/60">{formatPhone(user.phone)}</p>
                    {user.banned ? <p className="mt-1 text-sm text-[#c45c4a]">Заблокирован</p> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingBan({ id: user.id, name: user.name, banned: !user.banned })}
                    className={`rounded-2xl px-3 py-2 text-sm font-extrabold ${
                      user.banned ? "bg-moss text-ink" : "bg-[#c45c4a] text-card"
                    }`}
                  >
                    {user.banned ? "Разбанить" : "Бан"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {users.length === 0 ? <p className="mt-4 text-sm text-card/60">Никого не нашли.</p> : null}
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="mt-8 w-full rounded-2xl bg-[#c45c4a] py-4 font-bold text-card"
          >
            Сбросить тест
          </button>
        </>
      ) : (
        <ul className="mt-6 flex flex-col gap-2">
          {visibleTickets.length === 0 ? (
            <p className="text-sm text-card/60">{tab === "archive" ? "Архив пуст." : "Чатов пока нет."}</p>
          ) : null}
          {visibleTickets.map((ticket) => {
            const author = db.users.find((user) => user.id === ticket.userId);
            const last = ticket.messages[ticket.messages.length - 1];
            return (
              <li key={ticket.id} className="relative rounded-2xl bg-white/5 px-4 py-3">
                {!ticket.closed && supportNeedsReply(ticket) ? <SupportAlert /> : null}
                <p className="font-extrabold text-moss">{author?.name ?? "Пользователь"}</p>
                <p className="mt-1 text-sm text-card/60">{author ? formatPhone(author.phone) : ""}</p>
                <p className="mt-2">{last?.text ?? ""}</p>
                <button
                  type="button"
                  onClick={() => setTicketId(ticket.id)}
                  className="mt-3 w-full rounded-2xl bg-moss py-3 font-extrabold text-ink"
                >
                  Перейти в чат
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {ticketId ? <SupportChatSheet ticketId={ticketId} onClose={() => setTicketId(null)} /> : null}
      <button type="button" onClick={leave} className="mt-8 w-full rounded-2xl bg-white/5 py-4 font-bold">
        Выйти
      </button>
      {pendingBan ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-ink/70 px-6">
          <div className="w-full max-w-[360px] rounded-3xl bg-card p-5 text-ink">
            <p className="font-display text-2xl">{pendingBan.banned ? "Забанить?" : "Разбанить?"}</p>
            <p className="mt-2 text-sm">
              {pendingBan.banned
                ? `Пользователь «${pendingBan.name}» получит блокировку.`
                : `Снять блокировку с «${pendingBan.name}»?`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPendingBan(null)} className="rounded-2xl bg-ink/10 py-3 font-bold">
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  banUser(pendingBan.id, pendingBan.banned);
                  setPendingBan(null);
                }}
                className="rounded-2xl bg-moss py-3 font-extrabold"
              >
                Да
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {resetOpen ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-ink/70 px-6">
          <div className="w-full max-w-[360px] rounded-3xl bg-card p-5 text-ink">
            <p className="font-display text-2xl">Сбросить всё?</p>
            <p className="mt-2 text-sm">Удалятся дела, аккаунты, номера и рейтинги. Ваш аккаунт создателя останется.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setResetOpen(false)} className="rounded-2xl bg-ink/10 py-3 font-bold">
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  setResetOpen(false);
                }}
                className="rounded-2xl bg-[#c45c4a] py-3 font-extrabold text-card"
              >
                Сбросить
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function supportNeedsReply(ticket: { closed?: boolean; messages: { fromAdmin: boolean; createdAt: number }[] }) {
  if (ticket.closed) return false;
  const lastAdminAt = ticket.messages.reduce((latest, message) => (message.fromAdmin ? Math.max(latest, message.createdAt) : latest), 0);
  return ticket.messages.some((message) => !message.fromAdmin && message.createdAt > lastAdminAt);
}

function supportUnread(db: { support?: { userId: string; userReadAt?: number; messages: { fromAdmin: boolean; createdAt: number }[] }[] }, userId: string | undefined) {
  if (!userId) return false;
  const ticket = (db.support ?? []).find((item) => item.userId === userId);
  if (!ticket) return false;
  const readAt = ticket.userReadAt ?? 0;
  return ticket.messages.some((message) => message.fromAdmin && message.createdAt > readAt);
}

function SupportAlert() {
  return (
    <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#c45c4a] px-1 text-xs font-extrabold text-card">
      !
    </span>
  );
}

function Settings() {
  const { db, me, leave } = useStore();
  const { theme, setTheme } = useTheme();
  const [supportOpen, setSupportOpen] = useState(false);
  const unread = supportUnread(db, me?.id);
  const choice = (id: Theme, label: string) => (
    <button
      type="button"
      onClick={() => setTheme(id)}
      className={`rounded-2xl px-3 py-4 font-extrabold ${theme === id ? "bg-moss text-ink" : "bg-white/5"}`}
    >
      {label}
    </button>
  );

  return (
    <section className="pt-16">
      <Header kicker="аккаунт" title="Настройки" />
      <p className="mt-8 text-sm text-card/60">Тема</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {choice("dark", "Тёмная")}
        {choice("light", "Белая")}
      </div>
      <button
        type="button"
        onClick={() => setSupportOpen(true)}
        className="relative mt-8 w-full rounded-2xl bg-white/5 py-4 font-bold"
      >
        Поддержка
        {unread ? <SupportAlert /> : null}
      </button>
      <button type="button" onClick={leave} className="mt-3 w-full rounded-2xl bg-white/5 py-4 font-bold">
        Выйти
      </button>
      {supportOpen ? <SupportChatSheet onClose={() => setSupportOpen(false)} /> : null}
    </section>
  );
}

function RedCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#c45c4a] px-1.5 text-xs font-bold text-white">
      {count > 99 ? "99" : count}
    </span>
  );
}

function isRefusal(text: string) {
  return /выбрали другого|набор закрыт|снял вас|отменил|отказано/.test(text);
}

function Jobs({ onOpenProfile }: { onOpenProfile: (id: string) => void }) {
  const { db, me, activeJobs, myJobs, dismissNotice } = useStore();
  const [mine, setMine] = useState(false);
  const asks =
    me == null
      ? []
      : db.jobs.filter(
          (job) =>
            job.status === "open" &&
            !crewOf(job).includes(me.id) &&
            db.swipes.some((swipe) => swipe.jobId === job.id && swipe.userId === me.id && swipe.dir === "right"),
        );
  const readIds = new Set(db.reads.filter((mark) => mark.userId === me?.id).map((mark) => mark.noticeId));
  const refused = me
    ? db.notices.filter((item) => item.audience === "user" && item.userId === me.id && isRefusal(item.text) && !readIds.has(item.id))
    : [];
  const refusedByJob = [...refused.reduce((map, notice) => {
    const group = map.get(notice.jobId) ?? [];
    group.push(notice);
    map.set(notice.jobId, group);
    return map;
  }, new Map<string, typeof refused>()).values()];

  return (
    <section className="pt-16">
      <Header kicker="рядом" title="Дело" />
      {refusedByJob.map((group) => {
        const job = db.jobs.find((item) => item.id === group[0].jobId);
        return (
          <div key={group[0].jobId} className="field-line mt-3 flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3">
            <p className="min-w-0 flex-1 font-bold">В деле «{job?.title ?? "…"}» отказано</p>
            <button
              type="button"
              onClick={() => group.forEach((notice) => dismissNotice(notice.id))}
              className="field-line shrink-0 rounded-xl bg-card px-4 py-2 text-sm font-extrabold text-ink"
            >
              Окей
            </button>
          </div>
        );
      })}
      {myJobs.some((job) => job.status === "open" || job.status === "taken") ? (
        <button
          type="button"
          onClick={() => setMine(true)}
          className="mt-4 w-full rounded-full bg-white/10 py-4 font-extrabold"
        >
          Ваши дела
        </button>
      ) : null}
      {activeJobs.map((job) => (
        <ActiveJob key={job.id} job={job} />
      ))}
      {asks.length ? (
        <ul className="mt-4 space-y-2">
          {asks.map((job) => (
            <li key={job.id} className="rounded-3xl bg-white/5 p-4">
              <p className="font-extrabold">{job.title}</p>
              <p className="mt-1 text-sm text-moss">Запрос отправлен · ждёт выбора</p>
            </li>
          ))}
        </ul>
      ) : null}
      {!activeJobs.length && !asks.length ? <Empty text="Возьми дело или отдай своё." /> : null}
      {me
        ? db.jobs
            .flatMap((job) => {
              const crew = crewOf(job);
              if (!crew.length || (job.status !== "done" && job.status !== "failed")) return [];
              const targets = job.clientId === me.id ? crew : crew.includes(me.id) ? [job.clientId] : [];
              return targets
                .filter((targetId) => !db.reviews.some((review) => review.jobId === job.id && review.authorId === me.id && review.targetId === targetId))
                .map((targetId) => (
                  <div key={`${job.id}-${targetId}`} className="mt-4 rounded-3xl bg-white/5 p-4">
                    <p className="font-extrabold">{job.title}</p>
                    <p className="mt-1 text-sm text-card/50">{job.status === "done" ? "Сделано" : "Не выполнено"}</p>
                    <LeaveReview job={job} targetId={targetId} />
                  </div>
                ));
            })
        : null}
      {mine ? (
        <JobsSheet onOpenProfile={onOpenProfile} onClose={() => setMine(false)} />
      ) : null}
    </section>
  );
}

function JobsSheet({ onOpenProfile, onClose }: { onOpenProfile: (id: string) => void; onClose: () => void }) {
  const { leaving, close } = useLeave(onClose, 200);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 300);
    return () => window.clearTimeout(id);
  }, []);

  return createPortal(
    <div className={`pop-sheet fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-ink px-4 pt-[max(16px,env(safe-area-inset-top))] ${leaving || !ready ? "pointer-events-none" : ""} ${leaving ? "pop-out" : ""}`}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Ваши дела</h2>
        <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-4 py-2 font-bold">
          Закрыть
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-8">
        <MyJobs onOpenProfile={onOpenProfile} titled={false} onlyActive />
      </div>
    </div>,
    document.body,
  );
}

function MyJobs({
  onOpenProfile,
  titled = true,
  onlyActive = false,
}: {
  onOpenProfile: (id: string) => void;
  titled?: boolean;
  onlyActive?: boolean;
}) {
  const { db, me, userById, myJobs, closeJob, cancelJob, confirmDone, startJob } = useStore();
  const jobs = onlyActive ? myJobs.filter((job) => job.status === "open" || job.status === "taken") : myJobs;
  const [chatJob, setChatJob] = useState<Job | null>(null);
  const [ask, setAsk] = useState<{ jobId: string; kind: "cancel" | "done" | "fail" | "start" } | null>(null);
  const [early, setEarly] = useState(false);
  const finish = (job: Job, kind: "done" | "fail") => {
    if (!canFinish(job)) {
      setEarly(true);
      return;
    }
    setAsk({ jobId: job.id, kind });
  };
  const askText = {
    cancel: "Отменить дело?",
    done: "Подтвердить выполнение?",
    fail: "Отметить как\nневыполненное?",
    start: "Начать сейчас?",
  };

  return (
    <div className="mt-8">
      {titled ? <h2 className="font-display text-2xl">Твои дела</h2> : null}
      {jobs.length ? (
        <ul className="mt-3 space-y-2">
          {jobs.map((job) => {
            const crew = crewOf(job);
            const spots = spotsOf(job);
            return (
              <li key={job.id} className="rounded-3xl bg-white/5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-extrabold">{job.title}</p>
                  <p className="text-sm font-bold text-moss">{crew.length}/{spots}</p>
                </div>
                <p className="mt-1 text-sm text-card/50">{job.scheduledAt ? formatWhen(job.scheduledAt) : ""}</p>
                {job.details ? <p className="mt-2 text-sm text-card/70">{job.details}</p> : null}
                {formatPay(job) ? <p className="mt-2 text-sm font-bold text-moss">{formatPay(job)}</p> : null}
                <p className="mt-2 text-sm text-card/50">Посмотрели {job.views?.length ?? 0}</p>
                {crew.length ? (
                  <p className="mt-2 text-sm">
                    <span className="text-card/60">будет работать: </span>
                    {crew.map((id, index) => {
                      const person = userById(id);
                      return (
                        <span key={id}>
                          {index ? ", " : ""}
                          <button type="button" onClick={() => person && onOpenProfile(person.id)} className="bg-transparent font-bold text-moss">
                            «{person?.name ?? "…"}»
                          </button>
                        </span>
                      );
                    })}
                  </p>
                ) : null}
                {job.status === "open" || job.status === "taken" ? <Applicants job={job} onOpenProfile={onOpenProfile} /> : null}
                {job.status === "open" && crew.length > 0 && crew.length < spots ? (
                  <button
                    type="button"
                    onClick={() => setAsk({ jobId: job.id, kind: "start" })}
                    className="mt-3 w-full rounded-2xl bg-card px-4 py-3 text-sm font-extrabold text-ink"
                  >
                    Начать с {crew.length}/{spots}
                  </button>
                ) : null}
                {crew.length && (job.status === "open" || job.status === "taken") ? (
                  <button
                    type="button"
                    onClick={() => setChatJob(job)}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-moss px-4 py-3 text-sm font-extrabold text-ink"
                  >
                    Общий чат
                    <RedCount count={me ? unreadFor(db.messages, me.id, job, GROUP) : 0} />
                  </button>
                ) : null}
                {job.status === "open" || job.status === "taken" ? (
                  <button
                    type="button"
                    onClick={() => setAsk({ jobId: job.id, kind: "cancel" })}
                    className="mt-3 w-full rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold"
                  >
                    Отменить дело
                  </button>
                ) : null}
                {job.status === "taken" && job.workerId && !job.doneOk ? (
                  <button
                    type="button"
                    onClick={() => finish(job, "done")}
                    className="mt-3 w-full rounded-2xl bg-card px-4 py-3 text-sm font-extrabold text-ink"
                  >
                    Подтвердить выполнение
                  </button>
                ) : null}
                {job.status === "taken" && job.workerId ? (
                  <button
                    type="button"
                    onClick={() => finish(job, "fail")}
                    className="mt-3 w-full rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold"
                  >
                    Не выполнено
                  </button>
                ) : null}
                {job.status === "cancelled" ? <p className="mt-3 text-sm text-card/50">Отменено</p> : null}
                {job.status === "done" || job.status === "failed" ? (
                  <p className="mt-3 text-sm text-card/50">{job.status === "done" ? "Сделано" : "Не выполнено"}</p>
                ) : null}
                {(job.status === "done" || job.status === "failed") && crew.length
                  ? crew.map((id) => <LeaveReview key={id} job={job} targetId={id} />)
                  : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-card/60">{onlyActive ? "Активных дел нет." : "Пока ничего не отдавал."}</p>
      )}
      {chatJob && crewOf(chatJob).length ? (
        <ChatSheet
          job={chatJob}
          withId={chatJob.workerIds?.length ? GROUP : crewOf(chatJob)[0]}
          onClose={() => setChatJob(null)}
        />
      ) : null}
      {early
        ? createPortal(
            <div className="pop-back fixed inset-0 z-50 grid place-items-center bg-black/60 px-6">
              <div className="pop-card w-full max-w-[340px] rounded-3xl bg-ink p-5">
                <p className="font-display text-2xl leading-tight">Раньше часа нельзя</p>
                <button type="button" onClick={() => setEarly(false)} className="mt-5 w-full rounded-2xl bg-moss py-3 font-extrabold text-ink">
                  Окей
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
      {ask
        ? createPortal(
            <div className="pop-back fixed inset-0 z-50 grid place-items-center bg-black/60 px-6">
          <div className="pop-card w-full max-w-[340px] rounded-3xl bg-ink p-5">
            <p className="whitespace-pre-line font-display text-2xl leading-tight">{askText[ask.kind]}</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setAsk(null)} className="rounded-2xl bg-white/10 py-3 font-bold">
                Нет
              </button>
              <button
                type="button"
                onClick={() => {
                  if (ask.kind === "cancel") cancelJob(ask.jobId);
                  else if (ask.kind === "done") confirmDone(ask.jobId);
                  else if (ask.kind === "start") startJob(ask.jobId);
                  else closeJob(ask.jobId, "failed");
                  setAsk(null);
                }}
                className="rounded-2xl bg-moss py-3 font-extrabold text-ink"
              >
                Да
              </button>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function LeaveReview({ job, targetId }: { job: Job; targetId: string }) {
  const { db, me, addReview } = useStore();
  const [open, setOpen] = useState(false);
  const { leaving, close } = useLeave(() => setOpen(false), 200);
  const [score, setScore] = useState(5);
  const [text, setText] = useState("");
  const already = !!me && db.reviews.some((review) => review.jobId === job.id && review.authorId === me.id && review.targetId === targetId);
  if (!me || already) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 w-full rounded-2xl bg-card py-3 font-extrabold text-ink"
      >
        Оставить отзыв
      </button>
      {open ? (
        <form
          className={`pop-sheet fixed inset-0 z-40 mx-auto flex w-full max-w-[430px] flex-col bg-ink px-4 pt-[max(16px,env(safe-area-inset-top))] ${leaving ? "pop-out" : ""}`}
          onSubmit={(event) => {
            event.preventDefault();
            if (!text.trim()) return;
            addReview(job.id, targetId, score, text);
            setText("");
            setOpen(false);
          }}
        >
          <div className="flex items-center justify-between">
            <p className="font-display text-2xl">Отзыв</p>
            <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-4 py-2 font-bold">
              Закрыть
            </button>
          </div>
          <p className="mt-6 font-extrabold">{job.title}</p>
          <div className="mt-4 flex gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setScore(value)}
                className={`h-12 flex-1 rounded-xl font-extrabold ${score === value ? "bg-moss text-ink" : "bg-white/10"}`}
              >
                {value}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Как прошло"
            rows={4}
            className="mt-3 w-full rounded-2xl bg-white/5 px-4 py-3 outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="mt-4 rounded-2xl bg-moss py-4 font-extrabold text-ink disabled:opacity-40"
          >
            Оставить отзыв
          </button>
        </form>
      ) : null}
    </>
  );
}

function PickConfirm({
  title,
  text,
  onNo,
  onYes,
}: {
  title: string;
  text: string;
  onNo: () => void;
  onYes: () => void;
}) {
  const { leaving, close } = useLeave(onNo, 180);
  const hold = (event: { preventDefault: () => void; stopPropagation: () => void }, action: () => void) => {
    event.preventDefault();
    event.stopPropagation();
    window.setTimeout(action, 0);
  };
  return createPortal(
    <div
      className={`pop-back fixed inset-0 z-50 grid place-items-center bg-black/60 px-6 ${leaving ? "pop-out" : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      <div className={`pop-card w-full max-w-[340px] rounded-3xl bg-ink p-5 ${leaving ? "pop-out" : ""}`}>
        <p className="font-display text-2xl leading-tight">{title}</p>
        <p className="mt-2 whitespace-pre-line text-sm text-card/70">{text}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={(event) => hold(event, close)} className="rounded-2xl bg-white/10 py-3 font-bold">
            Нет
          </button>
          <button type="button" onClick={(event) => hold(event, onYes)} className="rounded-2xl bg-moss py-3 font-extrabold text-ink">
            Да
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Applicants({ job, onOpenProfile }: { job: Job; onOpenProfile: (id: string) => void }) {
  const { db, me, userById, ratingOf, doneCount, pickWorker, dropWorker } = useStore();
  const [chatWith, setChatWith] = useState<string | null>(null);
  const [pick, setPick] = useState<User | null>(null);
  const [drop, setDrop] = useState<User | null>(null);
  const quiet = useRef(0);
  const arm = () => {
    quiet.current = Date.now() + 700;
  };
  const crew = crewOf(job);
  const spots = spotsOf(job);
  const full = crew.length >= spots;
  const people = db.swipes
    .filter((swipe) => swipe.jobId === job.id && swipe.dir === "right")
    .map((swipe) => userById(swipe.userId))
    .filter((user): user is User => !!user)
    .sort((a, b) => (ratingOf(b.id) ?? -1) - (ratingOf(a.id) ?? -1) || doneCount(b.id) - doneCount(a.id));
  if (!people.length) return <p className="mt-3 text-sm text-card/50">Запросов пока нет</p>;

  return (
    <div className="mt-3">
      <p className="text-sm font-bold">Запросы · {people.length}</p>
      <ul className="mt-2 space-y-2">
        {people.map((user) => {
          const rating = ratingOf(user.id);
          const chosen = crew.includes(user.id);
          return (
            <li key={user.id} className="rounded-2xl bg-black/10 p-3">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  aria-pressed={chosen}
                  disabled={!chosen && full}
                  onClick={() => {
                    if (Date.now() < quiet.current) return;
                    if (chosen) setDrop(user);
                    else setPick(user);
                  }}
                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-sm font-extrabold ${chosen ? "border-moss bg-moss text-ink" : "border-card/40 bg-white/10"} disabled:opacity-100`}
                >
                  {chosen ? "✓" : ""}
                </button>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => onOpenProfile(user.id)} className="bg-transparent font-bold text-moss">
                    {user.name}
                  </button>
                  <p className="mt-1 text-sm text-card/60">
                    {rating ? `рейтинг ${rating.toFixed(1)}` : "нет рейтинга"} · сделано {doneCount(user.id)}
                  </p>
                </div>
              </div>
              {chosen ? null : (
                <button type="button" onClick={() => setChatWith(user.id)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 py-2 text-sm font-bold">
                  Написать
                  <RedCount count={me ? unreadFor(db.messages, me.id, job, user.id) : 0} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {chatWith ? <ChatSheet job={job} withId={chatWith} onClose={() => setChatWith(null)} /> : null}
      {pick ? (
        <PickConfirm
          title={crew.length + 1 >= spots ? "Подтвердить набор?" : `Выбрать ${pick.name}?`}
          text={
            crew.length + 1 >= spots
              ? `Набрано ${crew.length + 1}/${spots}\nбудет работать: ${[...crew.map((id) => userById(id)?.name), pick.name].filter((name): name is string => !!name).map((name) => `«${name}»`).join(", ")}`
              : `Станет ${crew.length + 1}/${spots}`
          }
          onNo={() => setPick(null)}
          onYes={() => {
            arm();
            pickWorker(job.id, pick.id);
            setPick(null);
          }}
        />
      ) : null}
      {drop ? (
        <PickConfirm
          title={`Убрать ${drop.name}?`}
          text={`Станет ${Math.max(0, crew.length - 1)}/${spots}`}
          onNo={() => setDrop(null)}
          onYes={() => {
            arm();
            dropWorker(job.id, drop.id);
            setDrop(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PostSheet({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const { postJob, myJobs } = useStore();
  const [title, setTitle] = useState("");
  const [pay, setPay] = useState("");
  const [unit, setUnit] = useState<PayUnit | null>(null);
  const [details, setDetails] = useState("");
  const [when, setWhen] = useState<number | null>(null);
  const [spots, setSpots] = useState(1);
  const [dateOpen, setDateOpen] = useState(false);
  const { leaving, close } = useLeave(onClose, 200);

  return (
    <div className={`pop-sheet fixed inset-0 z-20 mx-auto flex w-full max-w-[430px] flex-col bg-ink ${leaving ? "pop-out" : ""}`}>
      <div className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <p className="font-display text-2xl">Даю дело</p>
        <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
          Закрыть
        </button>
      </div>
      <form
        className="mt-6 space-y-2 px-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim() || !when || !Number(pay) || !unit) return;
          postJob(title, details, when, Number(pay), unit, spots);
          onPosted();
          onClose();
        }}
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Что сделать"
          className="field-line w-full rounded-2xl bg-white/5 px-4 py-4 text-lg outline-none"
        />
        <div className="field-line rounded-2xl bg-white/5 p-3">
          <p className="text-sm font-bold">Оплата</p>
          <input
            inputMode="numeric"
            value={formatMoney(pay)}
            onChange={(event) => setPay(event.target.value.replace(/\D/g, ""))}
            placeholder="Сумма"
            className="field-line mt-2 w-full rounded-xl bg-white/10 px-4 py-3 outline-none"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                ["hour", "В час"],
                ["job", "За сделанное"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setUnit(id)}
                className={`field-line rounded-xl py-3 text-sm font-extrabold ${unit === id ? "bg-moss text-ink" : "bg-white/10"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          placeholder="Где и что учесть"
          rows={3}
          className="field-line w-full rounded-2xl bg-white/5 px-4 py-4 outline-none"
        />
        <button
          type="button"
          onClick={() => setDateOpen(true)}
          className="field-line w-full rounded-2xl bg-white/5 px-4 py-4 text-left text-lg transition-transform active:scale-[0.99]"
        >
          {when ? formatWhen(when) : "Когда"}
        </button>
        <div className="field-line rounded-2xl bg-white/5 p-3">
          <p className="text-sm font-bold">Сколько человек</p>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setSpots(count)}
                className={`field-line rounded-xl py-3 text-sm font-extrabold ${spots === count ? "bg-moss text-ink" : "bg-white/10"}`}
              >
                {count}
              </button>
            ))}
          </div>
        </div>
        <button
          type="submit"
          disabled={!title.trim() || !when || !Number(pay) || !unit}
          className="w-full rounded-full bg-[#f6c6a0] py-4 font-extrabold text-ink disabled:opacity-40"
        >
          Опубликовать
        </button>
      </form>
      {dateOpen ? (
        <DateDialog
          marked={myJobs.flatMap((job) => (job.scheduledAt ? [job.scheduledAt] : []))}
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

function peopleWord(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "человек";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "человека";
  return "человек";
}

function formatMoney(value: number | string) {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatPay(job: Job) {
  if (!job.payAmount || !job.payUnit) return "";
  return `${formatMoney(job.payAmount)} ₽ ${job.payUnit === "hour" ? "в час" : "за сделанное"}`;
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

function DateDialog({
  marked,
  onClose,
  onPick,
}: {
  marked: number[];
  onClose: () => void;
  onPick: (value: number) => void;
}) {
  const [kind, setKind] = useState<"today" | "tomorrow" | "other" | null>(null);
  const [day, setDay] = useState<Date | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));

  const chosen =
    kind === "today" ? startOfDay(new Date()) : kind === "tomorrow" ? addDays(startOfDay(new Date()), 1) : day;
  const showTime = kind === "today" || kind === "tomorrow" || day !== null;
  const timeLabel =
    hour !== null && minute !== null
      ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
      : null;

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const { leaving, close } = useLeave(onClose, 180);

  const confirm = () => {
    if (!chosen || hour === null || minute === null) return;
    const next = new Date(chosen);
    next.setHours(hour, minute, 0, 0);
    onPick(next.getTime());
  };

  return createPortal(
    <div className={`pop-back fixed inset-0 z-50 grid place-items-center bg-black/60 px-6 ${leaving ? "pop-out" : ""}`}>
      <div className={`pop-card max-h-[85dvh] w-full max-w-[340px] overflow-y-auto rounded-3xl bg-ink p-5 ${leaving ? "pop-out" : ""}`}>
        <div className="flex items-center justify-between">
          <p className="font-display text-xl">Число и дата</p>
          <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
            Закрыть
          </button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              ["today", "Сегодня"],
              ["tomorrow", "Завтра"],
              ["other", "Другое число"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setKind(id);
                setDay(null);
                setHour(null);
                setMinute(null);
              }}
              className={`field-line rounded-2xl px-2 py-3 text-sm font-extrabold ${kind === id ? "bg-moss text-ink" : "bg-white/10"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {kind === "other" ? (
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setCursor(addMonths(cursor, -1))} className="rounded-xl bg-white/10 px-3 py-2" aria-label="Предыдущий месяц">
                ←
              </button>
              <p className="font-bold">{cursor.toLocaleDateString("ru", { month: "long", year: "numeric" })}</p>
              <button type="button" onClick={() => setCursor(addMonths(cursor, 1))} className="rounded-xl bg-white/10 px-3 py-2" aria-label="Следующий месяц">
                →
              </button>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1 text-center text-sm">
              {cells.map((value, index) => {
                if (!value) return <span key={`e${index}`} />;
                const date = new Date(cursor.getFullYear(), cursor.getMonth(), value);
                const past = date < startOfDay(new Date());
                const selected = day ? sameDay(date, day) : false;
                const busy = marked.some((ts) => sameDay(new Date(ts), date));
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={past}
                    onClick={() => setDay(date)}
                    className={`field-line rounded-xl py-2 ${selected ? "bg-moss font-extrabold text-ink" : "bg-white/5"} disabled:opacity-30`}
                  >
                    {value}
                    {busy ? <span className="mt-1 block h-1 w-1 justify-self-center rounded-full bg-[#c45c4a]" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {showTime ? (
          <button
            type="button"
            onClick={() => setTimeOpen(true)}
            className="field-line mt-4 w-full rounded-2xl bg-white/5 px-4 py-4 text-left text-lg"
          >
            {timeLabel ?? "Время"}
          </button>
        ) : null}
        <button
          type="button"
          disabled={!chosen || !timeLabel}
          onClick={confirm}
          className="mt-4 w-full rounded-full bg-moss py-4 font-extrabold text-ink disabled:opacity-40"
        >
          Готово
        </button>
      </div>
      {timeOpen ? (
        <TimeDialog
          hour={hour}
          minute={minute}
          onClose={() => setTimeOpen(false)}
          onPick={(nextHour, nextMinute) => {
            setHour(nextHour);
            setMinute(nextMinute);
            setTimeOpen(false);
          }}
        />
      ) : null}
    </div>,
    document.body,
  );
}

function nearestFive(minute: number) {
  return Math.floor(minute / 5) * 5;
}

function TimeDialog({
  hour,
  minute,
  onClose,
  onPick,
}: {
  hour: number | null;
  minute: number | null;
  onClose: () => void;
  onPick: (hour: number, minute: number) => void;
}) {
  const now = new Date();
  const [pickedHour, setPickedHour] = useState(hour ?? now.getHours());
  const [pickedMinute, setPickedMinute] = useState(minute ?? nearestFive(now.getMinutes()));
  const [hourDir, setHourDir] = useState(1);
  const [minuteDir, setMinuteDir] = useState(1);
  const { leaving, close } = useLeave(onClose, 180);

  const shiftHour = (step: number) => {
    setHourDir(step);
    setPickedHour((value) => (value + step + 24) % 24);
  };

  const shiftMinute = (step: number) => {
    setMinuteDir(step > 0 ? 1 : -1);
    setPickedMinute((value) => (value + step + 60) % 60);
  };

  return createPortal(
    <div className={`pop-back fixed inset-0 z-50 grid place-items-center bg-black/60 px-6 ${leaving ? "pop-out" : ""}`}>
      <div className={`pop-card w-full max-w-[340px] rounded-3xl bg-ink p-5 ${leaving ? "pop-out" : ""}`}>
        <div className="flex items-center justify-between">
          <p className="font-display text-xl">Время</p>
          <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
            Закрыть
          </button>
        </div>
        <div className="mt-6 flex items-center justify-center gap-8">
          <TimeStep
            label="Часы"
            value={pickedHour}
            direction={hourDir}
            onUp={() => shiftHour(1)}
            onDown={() => shiftHour(-1)}
          />
          <span className="pb-6 font-display text-4xl text-card/30">:</span>
          <TimeStep
            label="Минуты"
            value={pickedMinute}
            direction={minuteDir}
            onUp={() => shiftMinute(5)}
            onDown={() => shiftMinute(-5)}
          />
        </div>
        <button
          type="button"
          onClick={() => onPick(pickedHour, pickedMinute)}
          className="mt-6 w-full rounded-full bg-moss py-4 font-extrabold text-ink transition-transform duration-150 active:scale-[0.98]"
        >
          Готово
        </button>
      </div>
    </div>,
    document.body,
  );
}

function TimeStep({
  label,
  value,
  direction,
  onUp,
  onDown,
}: {
  label: string;
  value: number;
  direction: number;
  onUp: () => void;
  onDown: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onUp}
        aria-label={`${label} вперёд`}
        className="field-line grid h-11 w-16 place-items-center rounded-2xl bg-white/10 text-xl transition-transform duration-150 active:scale-[0.97]"
      >
        ↑
      </button>
      <p
        key={value}
        className={`font-display text-5xl leading-none ${direction > 0 ? "digit-up" : "digit-down"}`}
      >
        {String(value).padStart(2, "0")}
      </p>
      <button
        type="button"
        onClick={onDown}
        aria-label={`${label} назад`}
        className="field-line grid h-11 w-16 place-items-center rounded-2xl bg-white/10 text-xl transition-transform duration-150 active:scale-[0.97]"
      >
        ↓
      </button>
    </div>
  );
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function ActiveJob({ job }: { job: Job }) {
  const { userById, db, me } = useStore();
  const [chatOpen, setChatOpen] = useState(false);
  const live = db.jobs.find((item) => item.id === job.id) ?? job;

  return (
    <div className="mt-4 rounded-3xl border border-moss/40 bg-moss/10 p-4">
      <p className="text-sm font-bold text-moss">Активное</p>
      <p className="mt-1 text-xl font-extrabold">{live.title}</p>
      {live.scheduledAt ? <p className="mt-1 text-sm text-card/60">{formatWhen(live.scheduledAt)}</p> : null}
      {live.details ? <p className="mt-2 text-sm text-card/70">{live.details}</p> : null}
      {formatPay(live) ? <p className="mt-2 text-sm font-bold text-moss">{formatPay(live)}</p> : null}
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-moss px-4 py-3 font-extrabold text-ink"
      >
        Общий чат{userById(live.clientId) ? ` · ${userById(live.clientId)?.name}` : ""}
        <RedCount count={me ? unreadFor(db.messages, me.id, live, GROUP) : 0} />
      </button>
      {chatOpen ? (
        <ChatSheet job={live} withId={live.workerIds?.length ? GROUP : crewOf(live)[0]} onClose={() => setChatOpen(false)} />
      ) : null}
    </div>
  );
}

function formatClock(at: number) {
  return new Date(at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function Checks({ read }: { read: boolean }) {
  return (
    <svg viewBox="0 0 18 11" className={`h-3 w-4 ${read ? "text-ink" : "text-ink/60"}`} aria-hidden>
      <path
        d="M1 6.2 4.2 9.2 10.2 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {read ? (
        <path
          d="M7.2 6.2 10.4 9.2 16.4 2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

function ChatSheet({ job, withId, onClose }: { job: Job; withId: string; onClose: () => void }) {
  const { db, me, userById, messagesFor, sendMessage, markRead } = useStore();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const live = db.jobs.find((item) => item.id === job.id) ?? job;
  const messages = messagesFor(live.id, withId);
  const group = withId === GROUP;
  const otherId = me?.id === withId ? live.clientId : withId;
  const other = userById(otherId);
  const owner = userById(live.clientId);
  const crewNames = crewOf(live)
    .map((id) => userById(id)?.name)
    .filter((name): name is string => !!name)
    .map((name) => `«${name}»`)
    .join(", ");
  const { leaving, close } = useLeave(onClose, 200);
  const opened = useRef(Date.now());
  const readRef = useRef(markRead);
  readRef.current = markRead;
  const audience = group ? [live.clientId, ...crewOf(live)] : [live.clientId, withId];

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  useEffect(() => {
    readRef.current(live.id, withId);
  }, [messages.length, live.id, withId]);

  useEffect(() => {
    const jobId = live.id;
    const channel = withId;
    return () => readRef.current(jobId, channel);
  }, [live.id, withId]);

  return (
    <div className={`pop-sheet fixed inset-0 z-30 mx-auto flex w-full max-w-[430px] flex-col bg-ink ${leaving ? "pop-out" : ""}`}>
      <div className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <div>
          <p className="flex items-center gap-2 font-display text-2xl">
            {group ? "Общий чат" : (other?.name ?? "Чат")}
            <RedCount count={me ? unreadFor(db.messages, me.id, live, withId) : 0} />
          </p>
          <p className="text-sm text-card/50">
            {group && owner ? (
              <>
                <span className="font-bold text-clay">«{owner.name}» (владелец)</span>
                {crewNames ? `, ${crewNames}` : ""}
              </>
            ) : (
              live.title
            )}
          </p>
        </div>
        <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-3 py-2 text-sm font-bold">
          Закрыть
        </button>
      </div>
      <div className="mt-4 flex-1 space-y-2 overflow-y-auto px-4 pb-4">
        {messages.length ? (
          messages.map((message) => {
            const mine = message.authorId === me?.id;
            const author = userById(message.authorId);
            const isOwner = message.authorId === live.clientId;
            const fresh = message.createdAt >= opened.current;
            return (
              <div
                key={message.id}
                className={`max-w-[80%] rounded-2xl px-3 py-2 ${fresh ? "msg-in" : ""} ${mine ? "ml-auto bg-moss text-ink" : "bg-white/10"}`}
              >
                {group && (!mine || isOwner) ? (
                  <p className={`mb-1 text-xs font-bold ${isOwner ? "text-clay" : "text-moss"}`}>
                    {author?.name}
                    {isOwner ? " (владелец)" : ""}
                  </p>
                ) : null}
                <p className="whitespace-pre-wrap break-words">{message.text}</p>
                <p className={`mt-1 flex items-center justify-end gap-1 text-xs leading-none ${mine ? "text-ink/60" : "text-card/45"}`}>
                  <time dateTime={new Date(message.createdAt).toISOString()}>{formatClock(message.createdAt)}</time>
                  {mine ? <Checks read={seenByAll(message, audience)} /> : null}
                </p>
              </div>
            );
          })
        ) : (
          <p className="text-card/50">Напишите, как встретиться и что учесть.</p>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 px-4 pb-[max(16px,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          sendMessage(live.id, text, withId);
          setText("");
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Сообщение"
          className="min-w-0 flex-1 rounded-2xl bg-white/5 px-4 py-4 outline-none"
        />
        <button type="submit" className="rounded-2xl bg-moss px-4 py-4 font-extrabold text-ink">
          Ок
        </button>
      </form>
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
  const [asked, setAsked] = useState<Job | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const cards = deck.filter((job) => !skip.includes(job.id));
  const topId = cards[0]?.id;
  const { leaving, close } = useLeave(onClose, 200);
  useEffect(() => {
    if (topId && !asked) seeJob(topId);
  }, [topId, seeJob, asked]);
  return (
    <div className={`pop-sheet fixed inset-0 z-20 mx-auto flex w-full max-w-[430px] flex-col bg-ink px-4 pt-[max(16px,env(safe-area-inset-top))] ${leaving ? "pop-out" : ""}`}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Делаем</h2>
        <button type="button" onClick={close} className="rounded-2xl bg-white/10 px-4 py-2 font-bold">
          Закрыть
        </button>
      </div>
      {asked ? (
        <div className="soft-in mt-8">
          <p className="text-sm font-bold text-moss">Запрос отправлен</p>
          <h3 className="mt-2 font-display text-4xl leading-tight">{asked.title}</h3>
          <p className="mt-3 text-card/70">Отдающий выберет, с кем связаться.</p>
          <button
            type="button"
            onClick={() => setAsked(null)}
            className="mt-6 w-full rounded-full bg-white/10 py-4 font-bold"
          >
            Дальше
          </button>
        </div>
      ) : cards[0] ? (
        <Deck
          job={cards[0]}
          next={cards[1]}
          client={userById(cards[0].clientId)}
          onOpenProfile={onOpenProfile}
          onTaken={setAsked}
          onSkip={(id) => setSkip((prev) => (prev.includes(id) ? prev : [...prev, id]))}
        />
      ) : skip.length ? (
        <div className="mt-16">
          <Empty text="Пропущенные дела можно открыть снова." />
          <button
            type="button"
            onClick={() => setSkip([])}
            className="mt-6 w-full rounded-full bg-moss py-4 font-extrabold text-ink"
          >
            Открыть снова
          </button>
        </div>
      ) : (
        <Empty text="Свободных дел нет." />
      )}
    </div>
  );
}

function payParts(job: Job) {
  if (!job.payAmount || !job.payUnit) return null;
  return { amount: `${formatMoney(job.payAmount)} ₽`, unit: job.payUnit === "hour" ? "в час" : "за дело" };
}

function spotsLine(job: Job) {
  const filled = crewOf(job).length;
  const spots = spotsOf(job);
  if (filled) return `${filled} из ${spots}`;
  return `${spots} ${peopleWord(spots)}`;
}

function Deck({
  job,
  next,
  client,
  onOpenProfile,
  onTaken,
  onSkip,
}: {
  job: Job;
  next?: Job;
  client?: User;
  onOpenProfile: (id: string) => void;
  onTaken: (job: Job) => void;
  onSkip: (id: string) => void;
}) {
  const { swipe } = useStore();
  const cardRef = useRef<HTMLElement>(null);
  const takeRef = useRef<HTMLParagraphElement>(null);
  const skipRef = useRef<HTMLParagraphElement>(null);
  const start = useRef(0);
  const dragRef = useRef(0);

  const paint = (dx: number, flying: "left" | "right" | null) => {
    const card = cardRef.current;
    if (!card) return;
    if (flying) {
      card.style.transition = "transform 160ms ease-out, opacity 160ms ease-out";
      card.style.transform = `translateX(${flying === "right" ? 72 : -72}%) rotate(${flying === "right" ? 4 : -4}deg)`;
      card.style.opacity = "0";
    } else if (dx === 0) {
      card.style.transition = "transform 140ms ease-out";
      card.style.transform = "none";
      card.style.opacity = "1";
    } else {
      card.style.transition = "none";
      card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
      card.style.opacity = "1";
    }
    if (takeRef.current) takeRef.current.style.opacity = String(Math.min(1, Math.max(0, dx / 120)));
    if (skipRef.current) skipRef.current.style.opacity = String(Math.min(1, Math.max(0, -dx / 120)));
  };

  useEffect(() => {
    dragRef.current = 0;
    paint(0, null);
  }, [job.id]);

  const fly = (dir: "left" | "right") => {
    paint(dragRef.current, dir);
    window.setTimeout(() => {
      if (dir === "left") onSkip(job.id);
      else {
        swipe(job.id, dir);
        onTaken(job);
      }
    }, 160);
  };

  const release = () => {
    const dx = dragRef.current;
    if (dx > 96) fly("right");
    else if (dx < -96) fly("left");
    else {
      dragRef.current = 0;
      paint(0, null);
    }
  };

  return (
    <div className="relative mt-4 h-[500px]">
      {next ? (
        <article className="absolute inset-x-5 top-4 h-[360px] rounded-[32px] bg-card/50 p-6 text-ink/35">
          <h2 className="mt-8 font-display text-3xl leading-tight">{next.title}</h2>
        </article>
      ) : null}
      <article
        ref={cardRef}
        className="absolute inset-x-0 top-0 h-[390px] touch-none overflow-hidden rounded-[32px] bg-card text-ink shadow-[0_18px_40px_rgb(0_0_0/0.28)]"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          start.current = event.clientX;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const dx = event.clientX - start.current;
          dragRef.current = dx;
          paint(dx, null);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <p
          ref={takeRef}
          className="pointer-events-none absolute left-5 top-6 z-10 -rotate-6 rounded-xl border-[3px] border-[#1f6b3a] px-3 py-1 font-display text-2xl text-[#1f6b3a] opacity-0"
        >
          Беру
        </p>
        <p
          ref={skipRef}
          className="pointer-events-none absolute right-5 top-6 z-10 rotate-6 rounded-xl border-[3px] border-clay px-3 py-1 font-display text-2xl text-clay opacity-0"
        >
          Мимо
        </p>
        <PosterFace job={job} client={client} onOpenProfile={onOpenProfile} />
      </article>
      <div className="absolute inset-x-0 bottom-0 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => fly("left")}
          className="h-14 min-w-28 rounded-full bg-clay px-5 text-base font-extrabold text-card transition-transform duration-150 active:scale-[0.96]"
          aria-label="Отказаться"
        >
          Мимо
        </button>
        <button
          type="button"
          onClick={() => fly("right")}
          className="h-14 min-w-28 rounded-full bg-moss px-5 text-base font-extrabold text-ink transition-transform duration-150 active:scale-[0.96]"
          aria-label="Откликнуться"
        >
          Беру
        </button>
      </div>
    </div>
  );
}

function PosterFace({
  job,
  client,
  onOpenProfile,
}: {
  job: Job;
  client?: User;
  onOpenProfile: (id: string) => void;
}) {
  const pay = payParts(job);
  return (
    <div className="flex h-full flex-col p-5">
      <h2 className="mt-16 font-display text-4xl leading-[0.95]">{job.title}</h2>
      {job.details ? <p className="mt-3 line-clamp-3 text-base leading-snug text-ink/70">{job.details}</p> : null}
      {pay ? (
        <p className="mt-4 font-display text-5xl leading-none">
          {pay.amount}
          <span className="ml-2 font-sans text-base font-bold text-ink/70">{pay.unit}</span>
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap gap-2">
        {job.scheduledAt ? <span className="rounded-full bg-black/10 px-3 py-1.5 text-sm font-bold">{formatWhen(job.scheduledAt)}</span> : null}
        <span className="rounded-full bg-black/10 px-3 py-1.5 text-sm font-bold">{spotsLine(job)}</span>
      </div>
      <button
        type="button"
        onClick={() => client && onOpenProfile(client.id)}
        className="mt-3 flex items-center gap-3 bg-transparent text-left"
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-moss font-display text-sm text-ink">
          {client?.name.slice(0, 1) ?? "?"}
        </span>
        <span>
          <span className="block text-xs text-ink/70">отдаёт</span>
          <span className="block text-sm font-extrabold">{client?.name}</span>
        </span>
      </button>
    </div>
  );
}

function ProfileView({
  userId,
  onBack,
  onOpenProfile,
}: {
  userId: string;
  onBack: () => void;
  onOpenProfile: (id: string) => void;
}) {
  const { me, userById, reviewsAbout, ratingOf, doneCount, postedDoneCount, reviewSlots, addReview } =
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
        <button type="button" onClick={onBack} className="bg-transparent text-sm font-bold text-moss">
          К делам
        </button>
      ) : null}
      <Header kicker="профиль" title={user.name} />
      <dl className="mt-6 grid grid-cols-3 gap-2">
        <Stat label="Рейтинг" value={rating ? rating.toFixed(1) : "—"} />
        <Stat label="Сделано" value={String(doneCount(user.id))} />
        <Stat label="Выполнили" value={String(postedDoneCount(user.id))} />
      </dl>
      {mine ? <MyJobs onOpenProfile={onOpenProfile} /> : null}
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
