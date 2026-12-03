import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Chess } from 'chess.js';
import './style.css';

const SAMPLE = `[Event "Casual Game"]\n[Site "Chess Review Lab"]\n[Date "2026.12.03"]\n[White "Player"]\n[Black "Opponent"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. d5 Bf6 10. Re1 Ne7 *`;
const PIECES = { w: { k:'♔', q:'♕', r:'♖', b:'♗', n:'♘', p:'♙' }, b: { k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' } };

function makeGame(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const history = chess.history({ verbose: true });
  const replay = new Chess();
  const positions = [{ fen: replay.fen(), san: 'Start', color: null, move: null }];
  for (const move of history) {
    replay.move(move);
    positions.push({ fen: replay.fen(), san: move.san, color: move.color, move });
  }
  return { positions, headers: chess.getHeaders(), history };
}

function App() {
  const [pgn, setPgn] = useState(SAMPLE);
  const [game, setGame] = useState(() => makeGame(SAMPLE));
  const [index, setIndex] = useState(0);
  const [reviews, setReviews] = useState({});
  const [engineStatus, setEngineStatus] = useState('Starting Stockfish 19…');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [depth, setDepth] = useState(12);
  const [evalText, setEvalText] = useState('—');
  const [analysisQueue, setAnalysisQueue] = useState([]);
  const [currentAnalysis, setCurrentAnalysis] = useState(null);
  const [latestInfo, setLatestInfo] = useState(null);
  const engineRef = useRef(null);
  const timeoutRef = useRef(null);
  const latestInfoRef = useRef(null);
  const activeAnalysisRef = useRef(null);

  const board = useMemo(() => {
    const c = new Chess(game.positions[index]?.fen || new Chess().fen());
    return c.board();
  }, [game, index]);
  const selected = game.positions[index];
  const reviewRows = Object.values(reviews).sort((a,b) => a.ply - b.ply);

  useEffect(() => {
    const worker = new Worker('/engine/stockfish-19-single.js');
    engineRef.current = worker;
    worker.onmessage = (event) => {
      const line = String(event.data || '');
      if (line === 'uciok') worker.postMessage('isready');
      else if (line === 'readyok') setEngineStatus('Stockfish 19 ready · runs in this browser');
      else if (line.startsWith('info ')) {
        const d = line.match(/\bdepth (\d+)/)?.[1];
        const cp = line.match(/\bscore cp (-?\d+)/)?.[1];
        const mate = line.match(/\bscore mate (-?\d+)/)?.[1];
        const pv = line.match(/\bpv (.+)$/)?.[1];
        if (d && (cp || mate)) {
          const parsed = { depth: Number(d), cp: cp ? Number(cp) : null, mate: mate ? Number(mate) : null, pv: pv || '' };
          latestInfoRef.current = parsed;
          setLatestInfo(parsed);
        }
      } else if (line.startsWith('bestmove')) {
        const active = activeAnalysisRef.current;
        const info = latestInfoRef.current;
        if (active && info) {
          const cp = info.cp ?? (info.mate !== null ? (info.mate > 0 ? 1000 : -1000) : 0);
          const turn = active.fen.split(' ')[1];
          const whiteCp = turn === 'w' ? cp : -cp;
          const result = { fen: active.fen, whiteCp, display: info.mate !== null ? `M${Math.abs(info.mate)}` : `${(whiteCp/100).toFixed(2)}`, depth: info.depth, pv: info.pv };
          setReviews(prev => ({ ...prev, [active.ply]: { ...(prev[active.ply] || {}), ...result } }));
          setEvalText(result.display);
        }
        clearTimeout(timeoutRef.current);
        activeAnalysisRef.current = null;
        setCurrentAnalysis(null);
        setBusy(false);
        setAnalysisQueue(q => q.slice(1));
      }
    };
    worker.onerror = (event) => { setError(event.message || 'Could not load Stockfish 19.'); setEngineStatus('Engine failed to load'); };
    worker.postMessage('uci');
    return () => { clearTimeout(timeoutRef.current); worker.terminate(); };
  }, []);

  useEffect(() => {
    if (!analysisQueue.length || busy || engineStatus.startsWith('Starting')) return;
    const item = analysisQueue[0];
    setBusy(true); setCurrentAnalysis(item); activeAnalysisRef.current = item; setLatestInfo(null); latestInfoRef.current = null;
    engineRef.current?.postMessage('stop');
    engineRef.current?.postMessage(`position fen ${item.fen}`);
    engineRef.current?.postMessage(`go depth ${depth}`);
    timeoutRef.current = setTimeout(() => { engineRef.current?.postMessage('stop'); }, 25000);
  }, [analysisQueue, busy, engineStatus, depth]);

  useEffect(() => {
    const r = reviews[index];
    if (r) setEvalText(r.display);
    else setEvalText('—');
  }, [index, reviews]);

  function loadPgn() {
    try {
      const next = makeGame(pgn.trim());
      setGame(next); setIndex(0); setReviews({}); setAnalysisQueue([]); setError('');
    } catch (e) { setError(`PGN could not be read: ${e.message}`); }
  }

  function analyzeGame() {
    const queue = game.positions.map((p, ply) => ({ fen: p.fen, ply }));
    setReviews({}); setAnalysisQueue(queue); setIndex(0); setError('');
  }

  function analyzeCurrent() {
    setAnalysisQueue(q => [...q, { fen: selected.fen, ply: index }]);
  }

  const currentReview = reviews[index];
  const moveReview = (ply) => {
    const r = reviews[ply];
    if (!r || ply === 0) return 'Not analyzed';
    const before = reviews[ply - 1];
    if (!before) return 'Analyzing';
    const mover = game.positions[ply].color;
    const loss = mover === 'w' ? before.whiteCp - r.whiteCp : r.whiteCp - before.whiteCp;
    if (loss <= 15) return 'Best';
    if (loss <= 35) return 'Excellent';
    if (loss <= 70) return 'Good';
    if (loss <= 120) return 'Inaccuracy';
    if (loss <= 250) return 'Mistake';
    if (loss <= 500) return 'Blunder';
    return 'Blunder';
  };

  const pairs = [];
  for (let i = 1; i < game.positions.length; i += 2) pairs.push({ white: game.positions[i], black: game.positions[i+1], whitePly: i, blackPly: i+1 });
  const whiteName = game.headers.White || 'White';
  const blackName = game.headers.Black || 'Black';

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-icon">♞</div><div><b>CHESS REVIEW LAB</b><span>GAME ANALYSIS STUDIO</span></div></div><div className="top-right"><span className="engine-dot"/> {engineStatus}</div></header>
    <main className="layout">
      <section className="left-column">
        <div className="panel board-panel">
          <div className="section-head"><div><span className="eyebrow">POSITION REVIEW</span><h1>Game analysis</h1></div><span className="pill">{game.history.length} plies</span></div>
          <div className="board-wrap"><div className="eval-rail"><div className="eval-black"/><div className="eval-white" style={{height: `${Math.max(8, Math.min(92, 50 + ((currentReview?.whiteCp || 0) / 12)))}%`}}/><span>{evalText}</span></div><div className="chessboard">{board.flatMap((rank, ri) => rank.map((piece, ci) => <div key={`${ri}-${ci}`} className={`square ${(ri+ci)%2 ? 'dark' : 'light'}`}>{piece && <span className={`piece ${piece.color==='w'?'white-piece':'black-piece'}`}>{PIECES[piece.color][piece.type]}</span>}{ci===0 && <i className="coord rank">{8-ri}</i>}{ri===7 && <i className="coord file">{'abcdefgh'[ci]}</i>}</div>))}</div></div>
          <div className="board-controls"><button onClick={()=>setIndex(0)} disabled={index===0}>⏮</button><button onClick={()=>setIndex(Math.max(0,index-1))} disabled={index===0}>‹</button><span>{index===0?'Start':`${Math.ceil(index/2)}${index%2?'.':'…'} ${selected.san}`} <small> / {game.positions.length-1}</small></span><button onClick={()=>setIndex(Math.min(game.positions.length-1,index+1))} disabled={index===game.positions.length-1}>›</button><button onClick={()=>setIndex(game.positions.length-1)} disabled={index===game.positions.length-1}>⏭</button></div>
          <div className="players"><div><span className="avatar white-avatar">♔</span><div><b>{whiteName}</b><small>White</small></div></div><div><span className="avatar black-avatar">♚</span><div><b>{blackName}</b><small>Black</small></div></div></div>
        </div>
        <div className="panel pgn-panel"><div className="section-head"><div><span className="eyebrow">IMPORT A GAME</span><h2>Paste PGN</h2></div><button className="ghost" onClick={()=>setPgn(SAMPLE)}>Load sample</button></div><textarea value={pgn} onChange={e=>setPgn(e.target.value)} spellCheck="false" aria-label="PGN game text"/><div className="actions"><button className="secondary" onClick={loadPgn}>Load game</button><button className="primary" onClick={analyzeGame} disabled={!game.history.length || engineStatus.startsWith('Starting')}>Analyze with Stockfish 19</button></div>{error && <p className="error">{error}</p>}</div>
      </section>
      <section className="right-column">
        <div className="panel summary-panel"><div className="section-head"><div><span className="eyebrow">ENGINE SUMMARY</span><h2>Review insights</h2></div><span className="engine-label">SF 19</span></div><div className="summary-grid"><div><strong>{reviewRows.length}</strong><span>Positions analyzed</span></div><div><strong>{reviewRows.filter(r=>r.ply>0).length ? reviewRows.filter(r=>r.ply>0 && ['Blunder','Mistake'].includes(moveReview(r.ply))).length : '—'}</strong><span>Mistakes / blunders</span></div><div><strong>{currentReview?.display || '—'}</strong><span>Current evaluation</span></div></div><p className="privacy-note"><span>●</span> Analysis runs locally in your browser. Your PGN is not uploaded.</p></div>
        <div className="panel moves-panel"><div className="section-head"><div><span className="eyebrow">MOVE-BY-MOVE</span><h2>Game timeline</h2></div><span className="pill">{pairs.length} moves</span></div><div className="move-list"><div className="move-header"><span>#</span><span>{whiteName}</span><span>{blackName}</span></div>{pairs.map((pair,i)=><div className={`move-row ${index===pair.whitePly||index===pair.blackPly?'active-row':''}`} key={i}><span className="move-no">{i+1}.</span><button className={index===pair.whitePly?'selected-move':''} onClick={()=>setIndex(pair.whitePly)}>{pair.white?.san || '—'}{pair.white && <small className={`tag ${moveReview(pair.whitePly).toLowerCase()}`}>{moveReview(pair.whitePly)}</small>}</button><button className={index===pair.blackPly?'selected-move':''} onClick={()=>pair.black && setIndex(pair.blackPly)}>{pair.black?.san || '—'}{pair.black && <small className={`tag ${moveReview(pair.blackPly).toLowerCase()}`}>{moveReview(pair.blackPly)}</small>}</button></div>)}</div></div>
        <div className="panel coach-panel"><div className="section-head"><div><span className="eyebrow">MOVE EXPLAINER</span><h2>Coach notes</h2></div><button className="ghost" onClick={analyzeCurrent}>Analyze position</button></div>{currentReview ? <><div className="coach-status"><span className="status-dot"/>{moveReview(index)}</div><p>Engine evaluation: <b>{currentReview.display}</b> from White’s perspective. Best line: <code>{currentReview.pv || 'No principal variation recorded'}</code></p><small>Move labels compare engine evaluations before and after each move. They are approximate review categories, not official Chess.com labels.</small></> : <p className="muted">Select a move, then analyze the game to get Stockfish evaluations and move classifications.</p>}{busy && <div className="progress-line"><span/></div>}</div>
      </section>
    </main>
    <footer>CHESS REVIEW LAB <span>·</span> STOCKFISH 19 WASM <span>·</span> PRIVATE ON-DEVICE ANALYSIS</footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
