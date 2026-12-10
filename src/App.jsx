import React, { useEffect, useRef, useState } from "react";
import { getAltLogoPoints } from "../shared/alt-graph.js";

const api = async (path, body, token) => {
  // Netlify rewrite(/api/*)를 거치지 않고 Functions 주소를 직접 호출한다.
  // POST 본문과 Authorization 헤더가 리다이렉트 과정에서 누락되는 환경을 피한다.
  const r = await fetch(`/.netlify/functions/${path}`, {
    method: body !== undefined && body !== null ? "POST" : "GET",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Accept": "application/json", ...(body !== undefined && body !== null ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined
  });
  const raw = await r.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; }
  catch { throw new Error(`서버 응답을 읽지 못했습니다. (${path}, HTTP ${r.status})`); }
  if (!r.ok) throw new Error(data.error || `요청 실패 (${path}, HTTP ${r.status})`);
  return data;
};
const won = n => `${Math.round(Number(n || 0)).toLocaleString("ko-KR")}원`;

const STOCK_RULES = [
  { name:"맛소금융", group:"시장 흐름", rule:"현재 게임에 상장된 전체 종목 중 맛소금융을 제외한 나머지 종목의 주가 방향을 확인합니다.", detail:"4개 이상 상승하면 +20%, 4개 이상 하락하면 -10%, 어느 조건에도 해당하지 않으면 변동 없습니다.", note:"10종목 게임은 나머지 9개 종목, 기존 7종목 게임은 나머지 6개 종목을 집계합니다." },
  { name:"무조건설", group:"연동 종목", rule:"방어제철의 실제 적용 주가가 직전 가격보다 상승했는지 확인합니다.", detail:"방어제철이 상승하면 +10%, 상승하지 않으면 -10%입니다." },
  { name:"방어제철", group:"보유량 연동", rule:"이번 라운드 종료 시점의 전체 보유량과 직전 라운드 종료 시점의 전체 보유량을 비교합니다.", detail:"보유량이 1주 늘 때마다 -200원, 1주 줄 때마다 +200원입니다. 보유량 변화가 없으면 변동 없습니다." },
  { name:"알트엔터", group:"고정 변동", rule:"게임 생성 시 정해진 라운드별 변동 배열을 사용합니다.", detail:"24라운드 기준 상승은 정확히 3회이며 전체 누적 흐름은 하락입니다. 15라운드 게임은 앞의 15개 변동값을 사용하며, 이 구간에도 상승은 정확히 3회입니다.", note:"로고 그래프는 실제 알트엔터 변동 배열을 바탕으로 표시됩니다." },
  { name:"열림보안", group:"시크릿 연동", rule:"후자전자에 시크릿이 걸려 다음 라운드에 효과가 활성화되는지 확인합니다.", detail:"후자전자 시크릿이 활성화되면 +13%, 활성화되지 않으면 -1,000원입니다." },
  { name:"코요테크", group:"매수량 연동", rule:"이번 라운드 코요테크의 총매수량과 후자전자의 총매수량을 비교합니다.", detail:"코요테크 매수량이 더 많으면 +1,400원, 같거나 적으면 -700원입니다." },
  { name:"후자전자", group:"보유량 조건", rule:"이번 라운드 종료 시점의 전체 보유량을 확인합니다.", detail:"10주 이상 30주 이하(양 끝값 포함)이면 +1,500원, 그 외에는 -1,000원입니다." },
  { name:"새싹에너지", group:"신규 종목", rule:"방어제철의 실제 적용 주가가 직전 가격보다 상승했는지 확인합니다.", detail:"방어제철이 상승하면 +800원, 상승하지 않으면 -500원입니다." },
  { name:"한결유통", group:"신규 종목", rule:"이번 라운드 코요테크와 열림보안의 총매수량을 비교합니다.", detail:"코요테크 매수량이 더 많으면 +1,100원, 같거나 적으면 -600원입니다." },
  { name:"별빛미디어", group:"신규 종목", rule:"알트엔터의 실제 적용 주가가 직전 가격보다 상승했는지 확인합니다.", detail:"알트엔터가 상승하면 별빛미디어의 직전 주가 기준 +5%, 상승하지 않으면 -3%입니다.", note:"계산 결과는 원 단위로 반올림하며, 모든 종목의 최저 주가는 100원입니다." }
];
const clock = n => `${Math.floor(Number(n||0)/60).toString().padStart(2,"0")}:${(Number(n||0)%60).toString().padStart(2,"0")}`;
const ALT_LOGO_POINTS = getAltLogoPoints();
function AltTrendLogo({ variantKey = "home", onDoubleClick }) {
  // 게임방 코드로 로고 변형을 고정해 새 게임마다 달라지고, 새로고침해도 유지한다.
  const seed = Array.from(String(variantKey || "home")).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const points = ALT_LOGO_POINTS.map((point, index) => ({
    ...point,
    y: Math.max(13, Math.min(88, point.y + (((seed >>> (index % 16)) + index * 7) % 9 - 4))),
  }));
  const line = points.map(point => `${point.x},${point.y}`).join(" ");
  const rises = points.filter(point => point.rising);
  const accents = ["#e7b858", "#7dd3b0", "#8db8ef", "#d99acb", "#e59b70"];
  const accent = accents[seed % accents.length];
  return <svg onDoubleClick={onDoubleClick} title="두 번 클릭하면 로고를 크게 볼 수 있습니다" className="alt-logo-graph" viewBox="0 0 100 100" role="img" aria-label={`미스터리 거래소 로고 변형 ${seed % accents.length + 1}. 알트엔터 주가 추세 그래프`}>
    <path d="M5 90 H95" stroke="currentColor" opacity=".22" strokeWidth="1.5" fill="none" />
    <polyline points={line} fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    {rises.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="3.4" fill="#73d6a2" stroke="#142235" strokeWidth="1.5" />)}
  </svg>;
}

function StockPriceChart({ stock }) {
  const rows = Array.isArray(stock?.history) ? stock.history : [];
  if (stock?.history === null) return <div className="stock-chart-hidden">시크릿이 적용된 종목입니다. 주가 그래프를 확인할 수 없습니다.</div>;
  if (!rows.length) return <div className="stock-chart-empty">게임 시작 후 라운드가 진행되면 주가 그래프가 표시됩니다.</div>;
  const values = rows.map(row => Number(row.price));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const left = 42, right = 510, top = 18, bottom = 150;
  const x = i => rows.length === 1 ? (left + right) / 2 : left + i * (right - left) / (rows.length - 1);
  const y = value => bottom - ((value - min) / span) * (bottom - top);
  const points = rows.map((row, i) => `${x(i)},${y(Number(row.price))}`).join(" ");
  const last = rows[rows.length - 1];
  const first = rows[0];
  const delta = Number(last.price) - Number(first.price);
  const format = n => `${Math.round(n).toLocaleString("ko-KR")}원`;
  const ticks = [max, (max + min) / 2, min];
  return <div className="stock-chart-wrap">
    <div className="stock-chart-summary"><span>시작 {format(first.price)}</span><b className={delta >= 0 ? "up" : "down"}>{delta > 0 ? "+" : ""}{format(delta)}</b><span>현재 {format(last.price)}</span></div>
    <svg className="stock-price-chart" viewBox="0 0 540 190" role="img" aria-label={`${stock.name} 라운드별 주가 그래프`}>
      {ticks.map((v, i) => <g key={i}><line x1={left} x2={right} y1={y(v)} y2={y(v)} className="chart-gridline"/><text x="35" y={y(v)+4} textAnchor="end" className="chart-axis-label">{Math.round(v).toLocaleString("ko-KR")}</text></g>)}
      <polyline points={points} className="chart-line" />
      {rows.map((row, i) => <circle key={row.round} cx={x(i)} cy={y(Number(row.price))} r={rows.length > 18 ? 2.5 : 4} className="chart-point"><title>{row.round}라운드 · {format(row.price)}{row.change_amount ? ` (${row.change_amount > 0 ? "+" : ""}${format(row.change_amount)})` : ""}</title></circle>)}
      <text x={left} y="178" className="chart-axis-label">1R</text><text x={right} y="178" textAnchor="end" className="chart-axis-label">{last.round}R</text>
    </svg>
    <div className="stock-chart-caption">라운드가 끝날 때 확정된 주가를 연결한 그래프입니다.</div>
    <div className="stock-chart-history">{rows.map(row=><span key={row.round}><small>{row.round}R</small><b>{format(row.price)}</b><em className={Number(row.change_amount)>=0?"up":"down"}>{row.round===1?"시작":`${Number(row.change_amount)>0?"+":""}${format(row.change_amount)}`}</em></span>)}</div>
  </div>;
}

export default function App() {
  const [mode, setMode] = useState(() => localStorage.getItem("mystery_exchange_role") || "home");
  const [tab, setTab] = useState("market");
  const [room, setRoom] = useState(() => localStorage.getItem("mystery_exchange_room") || "");
  const [name, setName] = useState(() => localStorage.getItem("mystery_exchange_name") || "");
  const [pin, setPin] = useState("");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [teacherPassword, setTeacherPassword] = useState("");
  const [teacherDisplayName, setTeacherDisplayName] = useState("");
  const [teacherAuthMode, setTeacherAuthMode] = useState("login");
  const [teacherAccount, setTeacherAccount] = useState(() => { try { return JSON.parse(localStorage.getItem("mystery_exchange_teacher_account") || "null"); } catch { return null; } });
  const [token, setToken] = useState(() => localStorage.getItem("mystery_exchange_token") || "");
  const [game, setGame] = useState(null);
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState(null);
  const [logoExpanded, setLogoExpanded] = useState(false);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [teacherToken, setTeacherToken] = useState(() => localStorage.getItem("mystery_exchange_teacher_token") || "");
  const [teacherSessionToken, setTeacherSessionToken] = useState(() => localStorage.getItem("mystery_exchange_teacher_session") || "");
  const [teacherGames, setTeacherGames] = useState([]);
  const [schoolName, setSchoolName] = useState("");
  const [grade, setGrade] = useState("6학년");
  const [className, setClassName] = useState("1반");
  const [settings, setSettings] = useState({ rounds: 24, minutes: 5, ruleStrength: "normal" });
  const [engineTest, setEngineTest] = useState(null);
  const [teacherTab, setTeacherTab] = useState("operations");
  const [testingEngine, setTestingEngine] = useState(false);
  const [teacherSelectedPlayer, setTeacherSelectedPlayer] = useState("");
  const [teacherPreviewStock, setTeacherPreviewStock] = useState("");
  const refreshingRef = useRef(false);

  const refresh = async () => {
    if (!token || refreshingRef.current) return;
    refreshingRef.current = true;
    try { const s = await api("state", null, token); setState(s); setGame(s.game); }
    catch (e) { setMessage(e.message); }
    finally { refreshingRef.current = false; }
  };
  useEffect(() => {
    if (!token) return;
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [token]);

  // 남은 시간은 서버를 매초 호출하지 않고 브라우저에서 부드럽게 감소시킨다.
  useEffect(() => {
    if (state?.game?.status !== "running") return;
    const id = setInterval(() => setState(prev => {
      if (!prev?.game || prev.game.status !== "running") return prev;
      return { ...prev, game: { ...prev.game, seconds_remaining: Math.max(0, Number(prev.game.seconds_remaining || 0) - 1) } };
    }), 1000);
    return () => clearInterval(id);
  }, [state?.game?.status, state?.game?.round_started_at]);

  useEffect(() => {
    if (mode !== "teacher" || !teacherSessionToken) return;
    let cancelled = false;
    const loadGames = async () => {
      try {
        const result = await api("teacher-games", {}, teacherSessionToken);
        if (!cancelled) setTeacherGames(result.games || []);
      } catch (e) { if (!cancelled) { setMessage(e.message); if (String(e.message).includes("인증") || String(e.message).includes("로그인")) { localStorage.removeItem("mystery_exchange_teacher_session"); setTeacherSessionToken(""); setToken(""); setTeacherToken(""); setState(null); } } }
    };
    loadGames();
    const id = setInterval(loadGames, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [mode, teacherSessionToken]);

  const act = async fn => {
    setBusy(true); setMessage("");
    try {
      const result = await fn();
      await refresh();
      if (result?.message) setMessage(result.message);
      else if (result?.ok) setMessage("처리가 완료되었습니다.");
    }
    catch (e) { setMessage(e.message || "요청을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const join = () => act(async () => {
    const d = await api("join", { room_code: room.trim().toUpperCase(), player_name: name.trim() });
    localStorage.setItem("mystery_exchange_token", d.token);
    localStorage.setItem("mystery_exchange_role", "player");
    localStorage.setItem("mystery_exchange_room", room.trim().toUpperCase());
    localStorage.setItem("mystery_exchange_name", name.trim());
    setToken(d.token); setMode("player");
    if (d.reconnected) setMessage("기존 참가자 정보로 재접속했습니다. 이전 자산과 거래 기록을 이어서 이용할 수 있습니다.");
  });
  const returnToHome = () => {
    // 학생 입장 토큰만 정리하고 교사 계정 세션은 남겨 두어 첫 화면에서 다시 교사 관리실에 들어갈 수 있다.
    localStorage.removeItem("mystery_exchange_token");
    localStorage.removeItem("mystery_exchange_role");
    setToken(""); setState(null); setGame(null); setSelected(null); setTab("market"); setMode("home");
    setMessage("첫 화면으로 돌아왔습니다. 교사용 관리실에서 다시 로그인할 수 있습니다.");
  };
  const teacherLogin = () => act(async () => {
    const d = await api("teacher-login", { pin, action: teacherAuthMode, username: teacherUsername, password: teacherPassword, display_name: teacherDisplayName });
    localStorage.setItem("mystery_exchange_teacher_session", d.teacher_session_token);
    localStorage.setItem("mystery_exchange_teacher_account", JSON.stringify(d.teacher));
    localStorage.setItem("mystery_exchange_role", "teacher");
    setTeacherSessionToken(d.teacher_session_token); setTeacherAccount(d.teacher); setMode("teacher");
    setPin(""); setTeacherPassword("");
    const list = await api("teacher-games", {}, d.teacher_session_token);
    setTeacherGames(list.games || []);
    const first = (list.games || [])[0];
    if (first) {
      setToken(first.teacher_token); setTeacherToken(first.teacher_token); setRoom(first.room_code);
      localStorage.setItem("mystery_exchange_token", first.teacher_token);
      localStorage.setItem("mystery_exchange_teacher_token", first.teacher_token);
      localStorage.setItem("mystery_exchange_room", first.room_code);
    } else { setToken(""); setTeacherToken(""); setState(null); }
    setMessage(d.registered ? "교사 계정이 생성되었습니다. 기존 게임방이 있다면 최초 계정에 연결됩니다." : `${d.teacher.display_name} 교사 계정으로 로그인했습니다.`);
  });
  const create = () => act(async () => {
    const d = await api("create", { teacher_session_token: teacherSessionToken, school_name: schoolName, grade, class_name: className, rounds: settings.rounds, round_minutes: settings.minutes, rule_strength: settings.ruleStrength });
    localStorage.setItem("mystery_exchange_token", d.teacher_token); localStorage.setItem("mystery_exchange_teacher_token", d.teacher_token); localStorage.setItem("mystery_exchange_role", "teacher"); localStorage.setItem("mystery_exchange_room", d.room_code);
    setTeacherToken(d.teacher_token); setRoom(d.room_code); setToken(d.teacher_token); setMode("teacher");
    const list = await api("teacher-games", {}, teacherSessionToken); setTeacherGames(list.games || []);
    setState(null);
  });
  const selectTeacherGame = selectedGame => {
    setToken(selectedGame.teacher_token); setTeacherToken(selectedGame.teacher_token); setRoom(selectedGame.room_code); setState(null);
    localStorage.setItem("mystery_exchange_token", selectedGame.teacher_token);
    localStorage.setItem("mystery_exchange_teacher_token", selectedGame.teacher_token);
    localStorage.setItem("mystery_exchange_room", selectedGame.room_code);
  };
  const deleteTeacherGame = async selectedGame => {
    const label = `${selectedGame.school_name || "게임방"} · ${selectedGame.grade || ""} ${selectedGame.class_name || ""} (${selectedGame.room_code})`;
    if (!window.confirm(`${label} 게임방을 강제로 종료하고 삭제할까요?\n\n학생 참가 정보, 거래 내역, 주가 기록 등 이 게임방에 속한 모든 데이터가 영구 삭제됩니다. 다른 게임방에는 영향을 주지 않습니다.`)) return;
    setBusy(true); setMessage("");
    try {
      const result = await api("teacher-delete-game", { game_id: selectedGame.id }, teacherSessionToken);
      setTeacherGames(prev => prev.filter(g => g.id !== selectedGame.id));
      if (token === selectedGame.teacher_token) {
        setToken(""); setTeacherToken(""); setState(null); setGame(null); setRoom("");
        ["mystery_exchange_token","mystery_exchange_teacher_token","mystery_exchange_room"].forEach(k=>localStorage.removeItem(k));
      }
      setMessage(result.message || "게임방이 삭제되었습니다.");
    } catch (e) { setMessage(e.message || "게임방을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  };

  if (!token && mode !== "teacher") return <main className="shell">
    <header className="brand"><div className="mark" onDoubleClick={() => setLogoExpanded(true)}><AltTrendLogo variantKey={room || "home"} onDoubleClick={() => setLogoExpanded(true)} /></div><div><div className="eyebrow">MYSTERY STOCK EXCHANGE</div><h1>미스터리 거래소</h1><p>숨겨진 규칙을 찾아 최고의 투자자가 되어라.</p></div></header>
    <section className="home-grid">
      <article className="panel">
        <h2>게임 참가</h2><label>게임방 코드</label><input value={room} onChange={e=>setRoom(e.target.value)} placeholder="예: A7K9Q2"/>
        <label>학생 이름</label><input value={name} onChange={e=>setName(e.target.value)} placeholder="이름 또는 별명"/>
        <button disabled={busy || !room.trim() || !name.trim()} onClick={join}>거래소 입장</button>
      </article>
      <article className="panel">
        <h2>교사용 관리실</h2><p className="muted">공용 교사 인증 번호로 교사 여부를 확인한 뒤, 개인 교사 계정으로 로그인합니다. 게임방은 계정 소유자에게만 표시됩니다.</p>
        <div className="teacher-auth-switch"><button type="button" className={teacherAuthMode==="login"?"active":"ghost"} onClick={()=>setTeacherAuthMode("login")}>기존 교사 로그인</button><button type="button" className={teacherAuthMode==="register"?"active":"ghost"} onClick={()=>setTeacherAuthMode("register")}>처음 계정 만들기</button></div>
        <label>교사 공용 인증 번호</label><input type="password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="교사 공용 PIN"/>
        <label>개인 교사 계정 아이디</label><input value={teacherUsername} onChange={e=>setTeacherUsername(e.target.value)} placeholder="영문·숫자 또는 한글 3~30자" autoComplete="username"/>
        {teacherAuthMode==="register" && <><label>교사 표시 이름</label><input value={teacherDisplayName} onChange={e=>setTeacherDisplayName(e.target.value)} placeholder="예: 김교사"/></>}
        <label>개인 비밀번호</label><input type="password" value={teacherPassword} onChange={e=>setTeacherPassword(e.target.value)} placeholder="10자 이상" autoComplete={teacherAuthMode==="login"?"current-password":"new-password"}/>
        <button className="gold" disabled={busy || !pin || !teacherUsername.trim() || teacherPassword.length<10} onClick={teacherLogin}>{teacherAuthMode==="register"?"교사 개인 계정 만들기":"내 게임방 관리실 입장"}</button>
      </article>
    </section>
    {message && <p className="error">{message}</p>}
    <p className="foot">초기 자산 100,000원 · 상장 기업 10개 · 최저 주가 100원</p>
  </main>;

  if (mode === "teacher") return <main className="shell">
    <header className="top"><div><div className="eyebrow">TEACHER CONTROL · {teacherAccount?.display_name || "교사"}</div><h1>교사용 관리실</h1></div><button className="ghost" onClick={()=>{["mystery_exchange_token","mystery_exchange_teacher_token","mystery_exchange_teacher_session","mystery_exchange_role","mystery_exchange_room","mystery_exchange_name","mystery_exchange_teacher_account"].forEach(k=>localStorage.removeItem(k));setToken("");setTeacherToken("");setTeacherSessionToken("");setTeacherAccount(null);setMode("home");setState(null);}}>나가기</button></header>
    {!teacherSessionToken && <section className="panel"><h2>교사 계정 인증</h2><p className="muted">공용 교사 인증 번호와 개인 교사 계정으로 다시 인증해 주세요. 각 계정에는 본인이 만든 게임방만 표시됩니다.</p><div className="teacher-auth-switch"><button type="button" className={teacherAuthMode==="login"?"active":"ghost"} onClick={()=>setTeacherAuthMode("login")}>기존 교사 로그인</button><button type="button" className={teacherAuthMode==="register"?"active":"ghost"} onClick={()=>setTeacherAuthMode("register")}>처음 계정 만들기</button></div><label>교사 공용 인증 번호</label><input type="password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="교사 공용 PIN"/><label>개인 교사 계정 아이디</label><input value={teacherUsername} onChange={e=>setTeacherUsername(e.target.value)} placeholder="교사 계정 아이디"/>{teacherAuthMode==="register"&&<><label>교사 표시 이름</label><input value={teacherDisplayName} onChange={e=>setTeacherDisplayName(e.target.value)} placeholder="교사 이름"/></>}<label>개인 비밀번호</label><input type="password" value={teacherPassword} onChange={e=>setTeacherPassword(e.target.value)} placeholder="10자 이상"/><button className="gold" disabled={busy||!pin||!teacherUsername.trim()||teacherPassword.length<10} onClick={teacherLogin}>{teacherAuthMode==="register"?"교사 개인 계정 만들기":"내 게임방 관리실 입장"}</button></section>}
    <section className="panel teacher-game-list-panel">
      <div className="section-title"><h2>내 게임방</h2><small>{teacherGames.length}개 학급</small></div>
      <div className="teacher-game-list">{teacherGames.map(g=><div className="teacher-game-entry" key={g.id}><button type="button" className={`teacher-game-card ${token===g.teacher_token?"active":""}`} onClick={()=>selectTeacherGame(g)}><span><b>{g.school_name || "기존 게임"} · {g.grade || ""} {g.class_name || ""}</b><small>{g.room_code} · {g.current_round}/{g.total_rounds}라운드</small></span><em>{({waiting:"대기",running:"진행 중",paused:"일시 정지",finished:"종료",cancelled:"취소"})[g.status] || g.status}</em></button><button type="button" className="danger teacher-game-delete" disabled={busy} onClick={()=>deleteTeacherGame(g)}>강제 종료·삭제</button></div>)}{!teacherGames.length&&<p className="muted">아직 생성한 게임방이 없습니다. 아래에서 첫 게임방을 만들어 주세요.</p>}</div>
    </section>
    <section className="panel teacher-create-panel">
      <h2>새 학급 게임방 만들기</h2>
      <div className="teacher-create-grid"><div><label>학교명</label><input value={schoolName} onChange={e=>setSchoolName(e.target.value)} placeholder="예: 행복초등학교"/></div><div><label>학년</label><select value={grade} onChange={e=>setGrade(e.target.value)}>{["1학년","2학년","3학년","4학년","5학년","6학년","중학교","기타"].map(v=><option key={v}>{v}</option>)}</select></div><div><label>반</label><input value={className} onChange={e=>setClassName(e.target.value)} placeholder="예: 1반"/></div><div><label>게임 라운드</label><select value={settings.rounds} onChange={e=>setSettings({...settings,rounds:Number(e.target.value)})}><option value="24">24라운드</option><option value="15">15라운드</option></select></div><div><label>라운드 시간</label><select value={settings.minutes} onChange={e=>setSettings({...settings,minutes:Number(e.target.value)})}>{[1,2,3,4,5].map(n=><option value={n}>{n}분</option>)}</select></div><div><label>규칙 변형 강도</label><select value={settings.ruleStrength} onChange={e=>setSettings({...settings,ruleStrength:e.target.value})}><option value="weak">약하게 · 수치 변형 중심</option><option value="normal">보통 · 수치와 조건 변형</option><option value="strong">강하게 · 일부 작동 방식 변화</option></select></div></div><p className="muted rule-strength-help">게임방을 생성할 때마다 선택한 강도에 맞춰 새로운 규칙 조합이 만들어집니다. 생성 후에는 해당 게임방의 규칙이 고정됩니다.</p>
      <button className="gold" disabled={busy || !teacherSessionToken || !schoolName.trim() || !className.trim()} onClick={create}>학급 게임방 생성</button>
    </section>
    {token && <section className="panel"><div className="room-code">게임방 코드 <b>{room}</b></div><p>학생들에게 게임방 코드를 알려주세요.</p><div className="stats"><div><small>진행 라운드</small><b>{state?.game?.current_round || 0} / {state?.game?.total_rounds || settings.rounds}</b></div><div><small>참가자</small><b>{state?.players?.length || 0}명</b></div><div><small>상태</small><b>{({waiting:"시작 대기",running:"진행 중",paused:"일시 정지",finished:"종료",cancelled:"취소됨"})[state?.game?.status] || "대기"}</b></div></div></section>}
    {token && <nav className="tabs teacher-tabs"><button className={teacherTab==="operations"?"active":""} onClick={()=>setTeacherTab("operations")}>게임 운영</button><button className={teacherTab==="management"?"active":""} onClick={()=>setTeacherTab("management")}>기존 게임 관리</button><button className={teacherTab==="student"?"active":""} onClick={()=>setTeacherTab("student")}>학생 거래 화면</button><button className={teacherTab==="rules"?"active":""} onClick={()=>setTeacherTab("rules")}>주식 규칙</button></nav>}
    {token && teacherTab==="rules" && <section className="panel teacher-stock-rules">
      <div className="stock-rules-heading"><div><h2>{state?.stocks?.length || 10}개 주식 규칙</h2><p className="muted">현재 게임방에 실제 적용되는 규칙입니다. {state?.game?.rule_strength && state.game.rule_strength !== "original" ? `변형 강도: ${{weak:"약하게",normal:"보통",strong:"강하게"}[state.game.rule_strength]}` : "기존 규칙"}</p></div><span className="stock-rules-count">{state?.stocks?.length || 10}개 종목</span></div>
      <div className="stock-rules-grid">
        {(state?.actual_rules?.length ? state.actual_rules : STOCK_RULES).map((item,index)=><article className="stock-rule-card" key={item.name}>
          <div className="stock-rule-top"><span className="stock-rule-number">{String(index+1).padStart(2,"0")}</span><span className="stock-rule-group">{item.group}</span></div>
          <h3>{item.name}</h3><p>{item.rule}</p><strong>{item.detail}</strong>
          {item.note && <small>{item.note}</small>}
        </article>)}
      </div>
      <p className="stock-rules-footnote">공통 적용: 주가가 100원 아래로 내려가지 않도록 제한합니다. 기존에 생성된 7개 종목 게임은 기존 7개 종목 규칙으로 계속 진행됩니다.</p>
    </section>}
    {token && teacherTab==="operations" && <>
    <section className="panel">
      <h2>게임 시작 및 진행</h2>
      <p className="muted">학생 입장 여부를 확인한 뒤 게임을 시작하세요. 시작 후 학생 화면에 1라운드와 남은 시간이 표시됩니다.</p>
      <div className="actions">
        <button disabled={busy || state?.game?.status!=="waiting" || !(state?.players?.length)} onClick={()=>act(()=>api("start",{},token))}>게임 시작</button>
        <button className="ghost" disabled={busy || state?.game?.status!=="running"} onClick={()=>act(()=>api("pause",{},token))}>일시 정지</button>
        <button className="gold" disabled={busy || state?.game?.status!=="paused"} onClick={()=>act(()=>api("resume",{},token))}>게임 재개</button>
        <button className="danger" disabled={busy || state?.game?.status!=="running"} onClick={()=>act(()=>api("advance",{},token))}>라운드 강제 종료</button>
        <button className="danger cancel-game" disabled={busy || !["waiting","running","paused"].includes(state?.game?.status)} onClick={()=>{
          const status=state?.game?.status;
          const label=status==="waiting"?"시작 대기 중":status==="paused"?"일시 정지된":"진행 중인";
          if(window.confirm(`${label} 게임을 취소할까요?\n\n학생은 더 이상 거래할 수 없습니다. 게임 기록과 참가자 정보는 삭제되지 않습니다. 이 작업은 되돌릴 수 없습니다.`)) act(()=>api("cancel",{},token));
        }}>게임 취소</button>
      </div>
    </section>
    <section className="panel engine-test-panel">
      <div className="engine-test-heading"><div><h2>주가 변동 엔진 점검</h2><p className="muted">실제 게임 데이터는 변경하지 않고, 현재 적용된 계산식에 가상 데이터를 넣어 검사합니다.</p></div><button className="gold" disabled={testingEngine} onClick={async()=>{setTestingEngine(true);setEngineTest(null);try{const result=await api("engine-test",{},token);setEngineTest(result);}catch(e){setMessage(e.message);}finally{setTestingEngine(false);}}}>{testingEngine?"검사 중…":"테스트 실행"}</button></div>
      {engineTest && <div className="engine-test-results"><div className="engine-test-summary"><b>{engineTest.passed}/{engineTest.total}개 통과</b><span className={engineTest.failed?"test-fail":"test-pass"}>{engineTest.failed?`${engineTest.failed}개 실패`:"모든 테스트 통과"}</span></div>{engineTest.results.map((r,i)=><div className="engine-test-row" key={i}><span className={r.passed?"test-pass":"test-fail"}>{r.passed?"✓":"✕"}</span><div><b>{r.name}</b><small>{r.detail}</small></div></div>)}</div>}
    </section>
    </>}
    {token && teacherTab==="management" && <>
      <section className="panel"><h2>참가자별 자산 현황</h2><p className="muted">현재 보유 현금과 주식 평가액을 합산한 실시간 현황입니다.</p>
        <div className="management-table"><div className="management-row management-head"><b>참가자</b><b>현금</b><b>주식 평가액</b><b>총자산</b><b>시크릿</b></div>
        {(state?.player_details||[]).map((p,i)=><div className="management-row" key={p.id}><b>{i+1}. {p.name}</b><span>{won(p.cash)}</span><span>{won(p.stock_value)}</span><strong>{won(p.total_asset)}</strong><span>{p.secret_used?"사용 완료":"미사용"}</span></div>)}
        {!state?.player_details?.length && <p className="muted">아직 참가한 학생이 없습니다.</p>}</div>
      </section>
      <section className="panel"><h2>현재 라운드 종목 현황</h2><p className="muted">매수·매도량과 전체 보유량은 현재 라운드의 실제 거래 및 보유 수량을 기준으로 표시합니다.</p><StockTable stocks={state?.stocks||[]} onPick={()=>{}} /></section>
      <section className="panel"><h2>시크릿 사용 현황</h2>
        {(state?.secret_history||[]).length ? (state.secret_history||[]).map((x,i)=><div className="rank-row" key={`${x.player_name}-${x.used_round}-${i}`}><span>{x.player_name} · {x.stock_name} · {x.used_round}라운드 사용</span><b>{x.active?`${x.starts_round}~${x.ends_round}라운드 적용 중`:`${x.starts_round}~${x.ends_round}라운드 적용`}</b></div>) : <p className="muted">아직 적용된 시크릿이 없습니다.</p>}
      </section>
      <section className="panel"><h2>최근 거래 내역</h2>
        {(state?.trade_history||[]).length ? <div className="management-table"><div className="management-row trade-head"><b>라운드</b><b>학생</b><b>종목</b><b>거래</b><b>수량</b><b>단가</b></div>{state.trade_history.map(t=><div className="management-row trade-row" key={t.id}><span>{t.round_no}R</span><b>{t.player_name}</b><span>{t.stock_name}</span><span className={t.side==="buy"?"up":"down"}>{t.side==="buy"?"매수":"매도"}</span><span>{t.quantity}주</span><span>{won(t.unit_price)}</span></div>)}</div> : <p className="muted">아직 거래 내역이 없습니다.</p>}
      </section>
    </>}
    {token && teacherTab==="student" && <section className="panel student-preview-panel">
      <h2>학생 거래 화면 미리보기</h2>
      <p className="muted">학생을 선택하면 해당 학생에게 보이는 종목 가격·거래 현황과 보유 자산을 확인할 수 있습니다. 실제 거래 조작은 학생 기기에서 진행됩니다.</p>
      <label>확인할 학생</label>
      <select value={teacherSelectedPlayer} onChange={e=>{setTeacherSelectedPlayer(e.target.value);setTeacherPreviewStock("");}}>
        <option value="">학생을 선택하세요</option>
        {(state?.player_details||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {(()=>{
        const student=(state?.player_details||[]).find(p=>p.id===teacherSelectedPlayer);
        if(!student)return <p className="muted">학생을 선택하면 실제 학생 화면과 같은 정보가 표시됩니다.</p>;
        const holdings=new Map((student.portfolio||[]).map(p=>[Number(p.stock_id),p]));
        const hidden=(state?.stocks||[]).some(s=>s.secret_active);
        const previewStock=(state?.stocks||[]).find(s=>String(s.id)===String(teacherPreviewStock));
        return <div className="student-preview">
          <div className="student-preview-heading"><div><span className="eyebrow">STUDENT VIEW</span><h3>{student.name}의 거래 화면</h3></div><span className="preview-status">{state?.game?.status==="running"?"거래 가능":state?.game?.status==="paused"?"일시 정지":state?.game?.status==="waiting"?"시작 대기":"거래 종료"}</span></div>
          <div className="hero-stats"><div><small>보유 현금</small><b>{won(student.cash)}</b></div><div><small>주식 평가액</small><b>{hidden?"비공개":won(student.stock_value)}</b></div><div><small>시크릿 사용</small><b>{student.secret_used?"사용 완료":"미사용"}</b></div></div>
          <div className="preview-columns"><section><h3>상장 기업</h3><div className="stock-list">{(state?.stocks||[]).map(stock=>{const h=holdings.get(Number(stock.id));return <button type="button" className={`stock-row preview-stock ${String(teacherPreviewStock)===String(stock.id)?"chosen":""}`} key={stock.id} onClick={()=>setTeacherPreviewStock(String(stock.id))}><span className="stock-name"><b>{stock.name}</b><small>{stock.secret_active?"시크릿 적용 중":`보유 ${h?.quantity||0}주 · 매수 ${stock.buy_volume} / 매도 ${stock.sell_volume}`}</small></span><span className="stock-price"><b>{stock.secret_active?"비공개":won(stock.price)}</b><small>{stock.secret_active?"":`${Number(stock.change_amount)>=0?"+":""}${won(stock.change_amount)}`}</small></span></button>})}</div>
          {previewStock&&<div className="preview-trade-detail"><h4>{previewStock.name} 거래 화면</h4><div className="price-big">{previewStock.secret_active?"시크릿 적용 중":won(previewStock.price)}</div><div className="stats"><div><small>라운드 매수량</small><b>{previewStock.secret_active?"비공개":`${previewStock.buy_volume}주`}</b></div><div><small>라운드 매도량</small><b>{previewStock.secret_active?"비공개":`${previewStock.sell_volume}주`}</b></div><div><small>학생 보유량</small><b>{holdings.get(Number(previewStock.id))?.quantity||0}주</b></div></div><div className="stock-chart-panel"><h4>라운드별 주가 변화</h4><StockPriceChart stock={previewStock}/></div><label>거래 수량 미리보기</label><input type="number" value="1" disabled/><div className="actions"><button disabled>매수</button><button className="danger" disabled>매도</button><button className="gold" disabled>시크릿 사용</button></div><small className="muted">읽기 전용 미리보기이며 실제 주문은 실행되지 않습니다.</small></div>}
          </section>
          <section><h3>내 주식 보유 현황</h3><div className="preview-holdings">{(student.portfolio||[]).filter(p=>p.quantity>0).map(p=><div className="holding" key={p.stock_id}><span>{p.name}</span><b>{p.quantity}주</b><span>{hidden?"비공개":won(p.quantity*p.price)}</span></div>)}{!(student.portfolio||[]).some(p=>p.quantity>0)&&<p className="muted">보유 중인 주식이 없습니다.</p>}</div></section></div>
          <p className="muted preview-foot">이 화면은 선택한 학생의 현재 거래 화면을 읽기 전용으로 보여줍니다. 학생이 거래하면 자동으로 최신 정보가 반영됩니다.</p>
        </div>;
      })()}
    </section>}
    {message && <p className="error">{message}</p>}
    {logoExpanded && <div className="logo-lightbox" onClick={() => setLogoExpanded(false)}><button type="button" className="logo-lightbox-close" onClick={() => setLogoExpanded(false)}>닫기 ×</button><div className="logo-lightbox-mark" onDoubleClick={e=>e.stopPropagation()}><AltTrendLogo variantKey={room || "home"} /></div><p>미스터리 거래소</p></div>}
  </main>;

  const me = state?.me;
  const stocks = state?.stocks || [];
  const chosen = stocks.find(s=>s.id===selected);
  return <main className="shell">
    <header className="top student-top"><div className="student-top-brand"><div className="student-top-mark" onDoubleClick={() => setLogoExpanded(true)}><AltTrendLogo variantKey={state?.game?.room_code || room || "home"} onDoubleClick={() => setLogoExpanded(true)} /></div><div><div className="eyebrow">MYSTERY EXCHANGE · {state?.game?.room_code}</div><h1>미스터리 거래소</h1></div></div><div className="round-controls"><div className="round-pill">ROUND {state?.game?.current_round || 0} / {state?.game?.total_rounds}<br/><span className="timer">{clock(state?.game?.seconds_remaining)}</span></div><button type="button" className="ghost home-return" onClick={returnToHome} title="학생 화면을 나가 첫 화면으로 돌아갑니다">첫 화면</button></div></header>
    <section className="hero-stats">
      <div><small>게임 상태</small><b>{state?.game?.status==="running"?"거래 진행 중":state?.game?.status==="finished"?"게임 종료":state?.game?.status==="cancelled"?"게임 취소":state?.game?.status==="waiting"?"시작 대기":"일시 정지"}</b></div>
      <div><small>내 보유 현금</small><b>{won(me?.cash)}</b></div>
      <div><small>내 총자산</small><b>{me?.total_asset==null?"비공개":won(me.total_asset)}</b></div>
    </section>
    <nav className="tabs"><button className={tab==="market"?"active":""} onClick={()=>setTab("market")}>주식 현황</button><button className={tab==="portfolio"?"active":""} onClick={()=>setTab("portfolio")}>내 자산</button><button className={tab==="rules"?"active":""} onClick={()=>setTab("rules")}>규칙 추리</button></nav>
    {tab==="market" && <div className="content-grid">
      <section className="panel"><div className="section-title"><h2>상장 기업</h2><small>종목을 선택해 거래하세요</small></div><StockTable stocks={stocks} onPick={s=>{setSelected(s.id);setQty(1);}} selected={selected}/></section>
      <section className="panel"><h2>투자자 순위</h2>{(state?.players||[]).map((p,i)=><div className="rank-row"><span><i className={`medal m${i+1}`}>{i+1}</i>{p.name}</span><b>{p.total_asset==null?"비공개":won(p.total_asset)}</b></div>)}</section>
    </div>}
    {tab==="portfolio" && <section className="panel"><h2>내 주식 보유 현황</h2><div className="stats"><div><small>보유 현금</small><b>{won(me?.cash)}</b></div><div><small>주식 평가액</small><b>{me?.stock_value==null?"비공개":won(me.stock_value)}</b></div><div><small>총자산</small><b>{me?.total_asset==null?"비공개":won(me.total_asset)}</b></div></div>{(state?.portfolio||[]).map(p=><div className="holding"><span>{p.name}</span><b>{p.quantity}주</b><span>{p.price==null?"비공개":won(p.quantity*p.price)}</span></div>)}</section>}
    {tab==="rules" && <section className="panel"><h2>규칙 추리 노트</h2><p className="muted">각 종목의 기본 단서를 확인하고, 5,000원을 사용해 다음 공개 예정 힌트를 미리 볼 수 있습니다.</p>{(state?.rules||[]).map(r=><div className="rule" key={r.stock_name}><div className="rule-title"><b>{r.stock_name}</b><span>보유 현금 {won(me?.cash)}</span></div><p className="rule-text">{r.display.split(/(\[\[NEXT:.*?\]\])/g).map((part,i)=>part.startsWith("[[NEXT:")?<strong className="next-clue" key={i}>{part.slice(7,-2)}</strong>:part)}</p>{(r.paid_clues||[]).map((clue,i)=><div className="paid-clue" key={`${clue.round}-${i}`}><b>{clue.round}라운드 공개 예정 힌트 미리 보기</b><span>{clue.text}</span></div>)}<div className="rule-actions">{r.has_next_clue ? <button type="button" className="ghost clue-buy" disabled={busy||state?.game?.status!=="running"||Number(me?.cash||0)<5000||(r.paid_clues||[]).some(c=>Number(c.round)===Number(r.next_clue_round))} onClick={()=>act(()=>api("clue",{stock_id:r.stock_id},token))}>다음 힌트 미리 보기 · 5,000원</button>:<small className="muted">더 공개될 힌트가 없습니다.</small>}</div></div>)}</section>}
    {selected && chosen && <div className="modal-backdrop" onClick={()=>setSelected(null)}><section className="trade-modal" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setSelected(null)}>×</button><div className="eyebrow">STOCK DETAIL</div><h2>{chosen.name}</h2><div className="price-big">{chosen.price==null?"시크릿 적용 중":won(chosen.price)}</div><div className="stats"><div><small>라운드 매수량</small><b>{chosen.buy_volume==null?"비공개":chosen.buy_volume+"주"}</b></div><div><small>라운드 매도량</small><b>{chosen.sell_volume==null?"비공개":chosen.sell_volume+"주"}</b></div><div><small>전체 보유량</small><b>{chosen.total_held==null?"비공개":chosen.total_held+"주"}</b></div></div>
      <div className="stock-chart-panel"><h3>라운드별 주가 변화</h3><StockPriceChart stock={chosen}/></div>
      <label>거래 수량 (여러 주를 한 번에 거래할 수 있습니다)</label>
      <div className="quantity-control"><button type="button" className="ghost qty-step" disabled={qty<=1} onClick={()=>setQty(Math.max(1,Number(qty)-1))} aria-label="수량 줄이기">−</button><input type="number" min="1" max="100000" step="1" inputMode="numeric" value={qty} onChange={e=>{const v=e.target.value;setQty(v===""?"":Math.min(100000,Math.max(1,Math.floor(Number(v)||1))));}} onBlur={()=>setQty(Math.max(1,Math.floor(Number(qty)||1)))}/><button type="button" className="ghost qty-step" onClick={()=>setQty(Math.min(100000,Number(qty||1)+1))} aria-label="수량 늘리기">＋</button></div>
      <div className="quantity-presets"><span>빠른 선택</span>{[1,5,10,20].map(n=><button type="button" className="ghost" key={n} onClick={()=>setQty(n)}>{n}주</button>)}<button type="button" className="ghost" onClick={()=>setQty(Math.max(1,chosen.price==null?100000:Math.min(100000,Math.floor(Number(me?.cash||0)/Number(chosen.price)))))}>최대 매수</button><button type="button" className="ghost" onClick={()=>setQty(Math.max(1,Number(state?.portfolio?.find(p=>p.name===chosen.name)?.quantity||0)))}>최대 매도</button></div>
      <div className="estimate">예상 거래 금액: {chosen.price==null?"가격 비공개":won(chosen.price*Number(qty||1))}</div>
      <div className="actions"><button disabled={busy || state?.game?.status!=="running" || !Number.isInteger(Number(qty)) || Number(qty)<1 || (chosen.price!=null && Number(qty)*chosen.price>Number(me?.cash||0))} onClick={()=>act(()=>api("trade",{stock_id:chosen.id,side:"buy",quantity:Number(qty)},token))}>매수 {Number(qty)||1}주</button><button className="danger" disabled={busy || state?.game?.status!=="running" || !Number.isInteger(Number(qty)) || Number(qty)<1 || Number(qty)>Number(state?.portfolio?.find(p=>p.name===chosen.name)?.quantity||0)} onClick={()=>act(()=>api("trade",{stock_id:chosen.id,side:"sell",quantity:Number(qty)},token))}>매도 {Number(qty)||1}주</button><button className="gold" disabled={busy || state?.game?.status!=="running" || me?.secret_used || state?.game?.current_round>=state?.game?.total_rounds} onClick={()=>act(()=>api("secret",{stock_id:chosen.id},token))}>시크릿 사용</button></div>
      <small className="muted">시크릿이 적용된 종목도 거래할 수 있습니다. 이때 매매 금액은 화면에 표시되지 않습니다. 한 라운드에는 한 번만 등록할 수 있습니다. 이미 등록된 라운드에는 사용 기회가 소모되지 않습니다.</small>
    </section></div>}
    {message && <div className="toast">{message}<button onClick={()=>setMessage("")}>확인</button></div>}
    {logoExpanded && <div className="logo-lightbox" onClick={() => setLogoExpanded(false)}><button type="button" className="logo-lightbox-close" onClick={() => setLogoExpanded(false)}>닫기 ×</button><div className="logo-lightbox-mark" onDoubleClick={e=>e.stopPropagation()}><AltTrendLogo variantKey={state?.game?.room_code || room || "home"} /></div><p>미스터리 거래소</p></div>}
  </main>;
}

function StockTable({stocks,onPick,selected}) {
  return <div className="stock-list">{stocks.map(s=><button className={`stock-row ${selected===s.id?"chosen":""}`} key={s.id} onClick={()=>onPick(s)}>
    <span className="stock-name"><b>{s.name}</b><small>{s.price==null?"시크릿 적용 중":`${s.secret_active?"시크릿 적용 중 · ":""}보유 ${s.total_held}주 · 매수 ${s.buy_volume} / 매도 ${s.sell_volume}`}</small></span>
    <span className="stock-price"><b>{s.price==null?"비공개":`${Number(s.price).toLocaleString("ko-KR")}원`}</b><small className={Number(s.change_amount)>=0?"up":"down"}>{s.change_amount==null?"":`${s.change_amount>0?"+":""}${Number(s.change_amount).toLocaleString("ko-KR")}원`}</small></span>
  </button>)}</div>;
}
