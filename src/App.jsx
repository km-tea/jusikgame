import React, { useEffect, useMemo, useState } from "react";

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
const clock = n => `${Math.floor(Number(n||0)/60).toString().padStart(2,"0")}:${(Number(n||0)%60).toString().padStart(2,"0")}`;

export default function App() {
  const [mode, setMode] = useState("home");
  const [tab, setTab] = useState("market");
  const [room, setRoom] = useState("");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [token, setToken] = useState("");
  const [game, setGame] = useState(null);
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [teacherToken, setTeacherToken] = useState("");
  const [settings, setSettings] = useState({ rounds: 24, minutes: 5 });
  const [engineTest, setEngineTest] = useState(null);
  const [teacherTab, setTeacherTab] = useState("operations");
  const [testingEngine, setTestingEngine] = useState(false);

  const refresh = async () => {
    if (!token) return;
    try { const s = await api("state", null, token); setState(s); setGame(s.game); }
    catch (e) { setMessage(e.message); }
  };
  useEffect(() => {
    if (!token) return;
    refresh();
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, [token]);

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
    setToken(d.token); setMode("player");
  });
  const create = () => act(async () => {
    const d = await api("create", { pin, rounds: settings.rounds, round_minutes: settings.minutes });
    setTeacherToken(d.teacher_token); setRoom(d.room_code); setToken(d.teacher_token); setMode("teacher");
  });

  if (!token) return <main className="shell">
    <header className="brand"><div className="mark">M</div><div><div className="eyebrow">MYSTERY STOCK EXCHANGE</div><h1>미스터리 거래소</h1><p>숨겨진 규칙을 찾아 최고의 투자자가 되어라.</p></div></header>
    <section className="home-grid">
      <article className="panel">
        <h2>게임 참가</h2><label>게임방 코드</label><input value={room} onChange={e=>setRoom(e.target.value)} placeholder="예: A7K9Q2"/>
        <label>학생 이름</label><input value={name} onChange={e=>setName(e.target.value)} placeholder="이름 또는 별명"/>
        <button disabled={busy || !room.trim() || !name.trim()} onClick={join}>거래소 입장</button>
      </article>
      <article className="panel">
        <h2>교사용 게임 만들기</h2><label>교사 인증 번호</label><input type="password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="교사 PIN"/>
        <label>게임 라운드</label><select value={settings.rounds} onChange={e=>setSettings({...settings,rounds:Number(e.target.value)})}><option value="24">24라운드</option><option value="15">15라운드</option></select>
        <label>라운드 시간</label><select value={settings.minutes} onChange={e=>setSettings({...settings,minutes:Number(e.target.value)})}>{[1,2,3,4,5].map(n=><option value={n}>{n}분</option>)}</select>
        <button className="gold" disabled={busy || !pin} onClick={create}>새 게임방 만들기</button>
      </article>
    </section>
    {message && <p className="error">{message}</p>}
    <p className="foot">초기 자산 100,000원 · 상장 기업 7개 · 최저 주가 100원</p>
  </main>;

  if (mode === "teacher") return <main className="shell">
    <header className="top"><div><div className="eyebrow">TEACHER CONTROL</div><h1>교사용 관리실</h1></div><button className="ghost" onClick={()=>{setToken("");setMode("home");}}>나가기</button></header>
    <section className="panel"><div className="room-code">게임방 코드 <b>{room}</b></div><p>학생들에게 게임방 코드를 알려주세요.</p><div className="stats"><div><small>진행 라운드</small><b>{state?.game?.current_round || 0} / {state?.game?.total_rounds || settings.rounds}</b></div><div><small>참가자</small><b>{state?.players?.length || 0}명</b></div><div><small>상태</small><b>{({waiting:"시작 대기",running:"진행 중",paused:"일시 정지",finished:"종료",cancelled:"취소됨"})[state?.game?.status] || "대기"}</b></div></div></section>
    <nav className="tabs teacher-tabs"><button className={teacherTab==="operations"?"active":""} onClick={()=>setTeacherTab("operations")}>게임 운영</button><button className={teacherTab==="management"?"active":""} onClick={()=>setTeacherTab("management")}>기존 게임 관리</button></nav>
    {teacherTab==="operations" && <>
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
    {teacherTab==="management" && <>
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
    {message && <p className="error">{message}</p>}
  </main>;

  const me = state?.me;
  const stocks = state?.stocks || [];
  const chosen = stocks.find(s=>s.id===selected);
  return <main className="shell">
    <header className="top"><div><div className="eyebrow">MYSTERY EXCHANGE · {state?.game?.room_code}</div><h1>미스터리 거래소</h1></div><div className="round-pill">ROUND {state?.game?.current_round || 0} / {state?.game?.total_rounds}<br/><span className="timer">{clock(state?.game?.seconds_remaining)}</span></div></header>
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
    {tab==="rules" && <section className="panel"><h2>규칙 추리 노트</h2><p className="muted">공개된 단어와 다음 공개 힌트를 확인하세요. 가려진 부분의 길이는 유지됩니다.</p>{(state?.rules||[]).map(r=><div className="rule"><b>{r.stock_name}</b><p>{r.display.split(/(\[\[NEXT:.*?\]\])/g).map((part,i)=>part.startsWith("[[NEXT:")?<strong className="next-clue" key={i}>{part.slice(7,-2)}</strong>:part)}</p></div>)}</section>}
    {selected && chosen && <div className="modal-backdrop" onClick={()=>setSelected(null)}><section className="trade-modal" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setSelected(null)}>×</button><div className="eyebrow">STOCK DETAIL</div><h2>{chosen.name}</h2><div className="price-big">{chosen.price==null?"시크릿 적용 중":won(chosen.price)}</div><div className="stats"><div><small>라운드 매수량</small><b>{chosen.buy_volume==null?"비공개":chosen.buy_volume+"주"}</b></div><div><small>라운드 매도량</small><b>{chosen.sell_volume==null?"비공개":chosen.sell_volume+"주"}</b></div><div><small>전체 보유량</small><b>{chosen.total_held==null?"비공개":chosen.total_held+"주"}</b></div></div>
      <label>거래 수량</label><input type="number" min="1" step="1" value={qty} onChange={e=>setQty(Math.max(1,Number(e.target.value)||1))}/>
      <div className="estimate">예상 거래 금액: {chosen.price==null?"가격 비공개":won(chosen.price*qty)}</div>
      <div className="actions"><button disabled={busy || state?.game?.status!=="running"} onClick={()=>act(()=>api("trade",{stock_id:chosen.id,side:"buy",quantity:qty},token))}>매수</button><button className="danger" disabled={busy || state?.game?.status!=="running"} onClick={()=>act(()=>api("trade",{stock_id:chosen.id,side:"sell",quantity:qty},token))}>매도</button><button className="gold" disabled={busy || state?.game?.status!=="running" || me?.secret_used || state?.game?.current_round>=state?.game?.total_rounds} onClick={()=>act(()=>api("secret",{stock_id:chosen.id},token))}>시크릿 사용</button></div>
      <small className="muted">시크릿이 적용된 종목도 거래할 수 있습니다. 이때 매매 금액은 화면에 표시되지 않습니다. 같은 라운드의 시크릿 효과는 한 번만 적용됩니다.</small>
    </section></div>}
    {message && <div className="toast">{message}<button onClick={()=>setMessage("")}>확인</button></div>}
  </main>;
}

function StockTable({stocks,onPick,selected}) {
  return <div className="stock-list">{stocks.map(s=><button className={`stock-row ${selected===s.id?"chosen":""}`} key={s.id} onClick={()=>onPick(s)}>
    <span className="stock-name"><b>{s.name}</b><small>{s.price==null?"시크릿 적용 중":`${s.secret_active?"시크릿 적용 중 · ":""}보유 ${s.total_held}주 · 매수 ${s.buy_volume} / 매도 ${s.sell_volume}`}</small></span>
    <span className="stock-price"><b>{s.price==null?"비공개":`${Number(s.price).toLocaleString("ko-KR")}원`}</b><small className={Number(s.change_amount)>=0?"up":"down"}>{s.change_amount==null?"":`${s.change_amount>0?"+":""}${Number(s.change_amount).toLocaleString("ko-KR")}원`}</small></span>
  </button>)}</div>;
}
