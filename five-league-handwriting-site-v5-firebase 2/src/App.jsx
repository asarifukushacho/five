import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Eraser,
  Eye,
  EyeOff,
  Send,
  RotateCcw,
  MonitorUp,
  PenLine,
  Link as LinkIcon,
  ScreenShare,
  Lock,
  Wifi,
  AlertTriangle,
} from "lucide-react";
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db, hasFirebaseConfig } from "./firebase";

const DEFAULT_PLAYERS = ["1枠", "2枠", "3枠", "4枠", "5枠"];

function playerKey(index) {
  return `p${index + 1}`;
}

function makeBlankSubmissions(players) {
  return Object.fromEntries(players.map((_, index) => [playerKey(index), null]));
}

function makeDefaultRoom() {
  return {
    question: "日本でいちばん高い山は？",
    players: DEFAULT_PLAYERS,
    submissions: makeBlankSubmissions(DEFAULT_PLAYERS),
    publicReveal: false,
    createdAt: null,
    updatedAt: null,
  };
}

function normalizeRoom(data) {
  const fallback = makeDefaultRoom();
  const players = Array.isArray(data?.players) && data.players.length ? data.players : fallback.players;
  const submissions = { ...makeBlankSubmissions(players), ...(data?.submissions || {}) };

  return {
    ...fallback,
    ...data,
    players,
    submissions,
    publicReveal: Boolean(data?.publicReveal),
  };
}

function getParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    role: params.get("role") || "host",
    player: params.get("player") || "1",
    roomId: params.get("room") || "demo",
  };
}

function Button({ children, className = "", ...props }) {
  return (
    <button className={`button ${className}`} {...props}>
      {children}
    </button>
  );
}

function SetupError() {
  return (
    <main className="page">
      <div className="player-container">
        <section className="card setup-error">
          <AlertTriangle size={28} />
          <div>
            <h1>Firebase設定がまだ入っていません</h1>
            <p>
              `.env.example` を `.env` にコピーして、Firebase Console の Web App 設定値を貼ってください。
              そのあと `npm run dev` を再起動します。
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}

function LoadingScreen({ roomId }) {
  return (
    <main className="page">
      <div className="player-container">
        <section className="card loading-card">
          <Wifi size={28} />
          <div>
            <h1>部屋に接続中</h1>
            <p>room: {roomId}</p>
          </div>
        </section>
      </div>
    </main>
  );
}

function DrawingPad({ onSubmit, disabled }) {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);

  const getPoint = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const source = event.touches?.[0] ?? event;

    return {
      x: (source.clientX - rect.left) * (canvas.width / rect.width),
      y: (source.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const begin = (event) => {
    if (disabled) return;
    event.preventDefault();

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const p = getPoint(event);

    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#111827";

    setDrawing(true);
  };

  const move = (event) => {
    if (!drawing || disabled) return;
    event.preventDefault();

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const p = getPoint(event);

    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasInk(true);
  };

  const end = () => setDrawing(false);

  const clear = () => {
    if (disabled) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  const makeImageDataUrl = () => {
    const source = canvasRef.current;
    const out = document.createElement("canvas");
    out.width = source.width;
    out.height = source.height;
    const ctx = out.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(source, 0, 0);

    return out.toDataURL("image/jpeg", 0.72);
  };

  const submit = () => {
    if (disabled) return;

    onSubmit(makeImageDataUrl());
    setHasInk(false);
    clear();
  };

  return (
    <div className={`drawing-pad ${disabled ? "locked-drawing-pad" : ""}`}>
      <div className="canvas-shell">
        {disabled && (
          <div className="canvas-lock-overlay">
            <Lock size={26} />
            <strong>公開中は回答を変更できません</strong>
          </div>
        )}

        <canvas
          ref={canvasRef}
          width={700}
          height={360}
          className="canvas"
          onMouseDown={begin}
          onMouseMove={move}
          onMouseUp={end}
          onMouseLeave={end}
          onTouchStart={begin}
          onTouchMove={move}
          onTouchEnd={end}
        />
      </div>

      <div className="button-row">
        <Button className="secondary" onClick={clear} disabled={disabled}>
          <Eraser size={16} /> 消す
        </Button>
        <Button className="primary grow" onClick={submit} disabled={disabled || !hasInk}>
          <Send size={16} /> 提出
        </Button>
      </div>
    </div>
  );
}

function AnswerImage({ image, fallback = "未提出" }) {
  if (!image) return <div className="waiting-text">{fallback}</div>;
  return <img src={image} alt="回答" className="answer-image" />;
}

function HostAnswerTile({ name, image }) {
  return (
    <div className="tile">
      <div className="tile-header">
        <strong>{name}</strong>
        <span className={`badge ${image ? "done" : "waiting"}`}>
          {image ? "提出済" : "未提出"}
        </span>
      </div>

      <div className="answer-box">
        <AnswerImage image={image} />
      </div>
    </div>
  );
}

function PublicAnswerTile({ name, image, reveal }) {
  return (
    <div className="tile public-tile">
      <div className="tile-header">
        <strong>{name}</strong>
      </div>

      <div className="answer-box">
        {reveal ? (
          <AnswerImage image={image} fallback="未提出" />
        ) : (
          <div className="hidden-answer">公開待ち</div>
        )}
      </div>
    </div>
  );
}

function HostView({ room, roomId, patchRoom, resetRoom }) {
  const [playersText, setPlayersText] = useState(room.players.join("、"));
  const submittedCount = room.players.filter((_, index) => room.submissions[playerKey(index)]).length;
  const origin = window.location.origin + window.location.pathname;

  useEffect(() => {
    setPlayersText(room.players.join("、"));
  }, [room.players]);

  const playerLinks = room.players.map((name, index) => ({
    name,
    url: `${origin}?role=player&player=${index + 1}&room=${encodeURIComponent(roomId)}`,
  }));

  const publicUrl = `${origin}?role=public&room=${encodeURIComponent(roomId)}`;

  const applyPlayers = async () => {
    const players = playersText
      .split(/[、,\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    const nextPlayers = players.length ? players : DEFAULT_PLAYERS;
    const nextSubmissions = Object.fromEntries(
      nextPlayers.map((_, index) => [playerKey(index), room.submissions[playerKey(index)] ?? null])
    );

    await patchRoom({
      players: nextPlayers,
      submissions: nextSubmissions,
      publicReveal: false,
    });
  };

  const resetRound = async () => {
    await patchRoom({
      submissions: makeBlankSubmissions(room.players),
      publicReveal: false,
    });
  };

  return (
    <main className="page">
      <div className="container">
        <header className="hero">
          <div>
            <div className="pill">
              <MonitorUp size={16} /> 司会者確認画面
            </div>
            <h1>司会者用 回答チェック</h1>
            <p>
              room: <strong>{roomId}</strong>。別端末・スマホから同じroomのURLを開くとリアルタイムで同期されます。
            </p>
          </div>

          <div className="status-card">
            <span>提出状況</span>
            <strong>
              {submittedCount} / {room.players.length}
            </strong>
          </div>
        </header>

        <section className="layout">
          <aside className="side">
            <section className="card">
              <h2>
                <MonitorUp size={20} /> 司会者設定
              </h2>

              <label>
                問題文
                <textarea
                  className="question-editor"
                  value={room.question}
                  onChange={(e) => patchRoom({ question: e.target.value })}
                />
              </label>

              <label>
                参加者名・枠名
                <textarea
                  value={playersText}
                  onChange={(e) => setPlayersText(e.target.value)}
                />
              </label>

              <div className="button-row">
                <Button className="secondary grow" onClick={applyPlayers}>
                  枠を反映
                </Button>
                <Button className="secondary" onClick={resetRound}>
                  <RotateCcw size={16} /> リセット
                </Button>
              </div>

              <Button
                className="primary full"
                onClick={() => patchRoom({ publicReveal: !room.publicReveal })}
              >
                {room.publicReveal ? <EyeOff size={16} /> : <Eye size={16} />}
                {room.publicReveal ? "一斉公開を閉じる" : "一斉に公開する"}
              </Button>

              <Button className="danger full" onClick={resetRoom}>
                部屋を初期化
              </Button>

              <p className="note">
                一斉公開中は、参加者側の回答上書きも自動でロックされます。
              </p>
            </section>

            <section className="card">
              <h2>
                <ScreenShare size={20} /> 一斉公開用URL
              </h2>

              <div className="link-card important-link">
                <strong>一斉公開画面</strong>
                <a href={publicUrl} target="_blank" rel="noreferrer">
                  {publicUrl}
                </a>
              </div>
            </section>

            <section className="card">
              <h2>
                <LinkIcon size={20} /> 参加者URL
              </h2>

              <p className="note">
                スマホで使う場合は、Vercel等に公開したURLを送るのが一番簡単です。ローカル確認ならMacと同じWi-Fi内でNetwork URLを使います。
              </p>

              <div className="link-list">
                {playerLinks.map((link) => (
                  <div className="link-card" key={link.name}>
                    <strong>{link.name}</strong>
                    <a href={link.url} target="_blank" rel="noreferrer">
                      {link.url}
                    </a>
                  </div>
                ))}
              </div>
            </section>
          </aside>

          <section className="board card">
            <div className="question">
              <span>現在の問題</span>
              <strong>{room.question}</strong>
            </div>

            <div className="grid">
              {room.players.map((name, index) => (
                <HostAnswerTile
                  key={playerKey(index)}
                  name={name}
                  image={room.submissions[playerKey(index)]}
                />
              ))}
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

function PublicView({ room }) {
  const submittedCount = room.players.filter((_, index) => room.submissions[playerKey(index)]).length;

  return (
    <main className="page public-page">
      <div className="container">
        <header className="public-hero">
          <div className="pill dark-pill">
            <ScreenShare size={16} /> 一斉公開画面
          </div>

          <div className="public-question">
            <span>問題</span>
            <strong>{room.question}</strong>
          </div>

          <div className="public-status">
            {room.publicReveal ? "回答公開中" : `公開待ち　提出 ${submittedCount}/${room.players.length}`}
          </div>
        </header>

        <section className="public-board">
          <div className="grid public-grid">
            {room.players.map((name, index) => (
              <PublicAnswerTile
                key={playerKey(index)}
                name={name}
                image={room.submissions[playerKey(index)]}
                reveal={room.publicReveal}
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function PlayerView({ room, playerIndex, submitAnswer }) {
  const safeIndex = Math.max(0, Math.min(room.players.length - 1, playerIndex - 1));
  const key = playerKey(safeIndex);
  const playerName = room.players[safeIndex] || "参加者";
  const submittedImage = room.submissions[key];
  const isLocked = room.publicReveal;

  const submitForPlayer = (image) => {
    if (isLocked) return;
    submitAnswer(key, image);
  };

  return (
    <main className="page player-page">
      <div className="player-container">
        <header className="player-header">
          <div className="pill">
            <PenLine size={16} /> 参加者画面
          </div>
          <h1>{playerName}</h1>
          <p>自分の回答を書いて提出してください。問題文は司会者が変更すると自動で変わります。</p>
        </header>

        <section className="card sticky-question-card">
          <div className="question player-question">
            <span>現在の問題</span>
            <strong>{room.question}</strong>
          </div>
        </section>

        {isLocked && (
          <section className="card public-open-card locked-card">
            <Lock size={24} />
            <div>
              <strong>回答公開中のため、回答は変更できません</strong>
              <p>司会者が一斉公開を閉じると、再び回答を書けるようになります。</p>
            </div>
          </section>
        )}

        <section className="card">
          <h2>
            <PenLine size={20} /> 回答を書く
          </h2>
          <DrawingPad onSubmit={submitForPlayer} disabled={isLocked} />
        </section>

        <section className="card">
          <h2>あなたの提出済み回答</h2>
          <div className="player-submitted-answer">
            {submittedImage ? (
              <img src={submittedImage} alt="あなたの提出済み回答" className="answer-image" />
            ) : (
              <div className="waiting-text">まだ提出されていません</div>
            )}
          </div>

          <p className="note">
            {isLocked
              ? "公開中は上書きできません。"
              : "もう一度書いて提出すると、あなたの回答を上書きできます。"}
          </p>
        </section>
      </div>
    </main>
  );
}

export default function App() {
  const [{ role, player, roomId }, setParams] = useState(getParams());
  const [room, setRoom] = useState(null);
  const [loadError, setLoadError] = useState("");

  const roomRef = useMemo(() => {
    if (!hasFirebaseConfig) return null;
    return doc(db, "rooms", roomId);
  }, [roomId]);

  useEffect(() => {
    const onPop = () => setParams(getParams());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!hasFirebaseConfig || !roomRef) return;

    const unsubscribe = onSnapshot(
      roomRef,
      async (snapshot) => {
        if (!snapshot.exists()) {
          const initialRoom = makeDefaultRoom();
          await setDoc(roomRef, {
            ...initialRoom,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setRoom(initialRoom);
          return;
        }

        setRoom(normalizeRoom(snapshot.data()));
      },
      (error) => {
        setLoadError(error.message);
      }
    );

    return unsubscribe;
  }, [roomRef]);

  const patchRoom = async (patch) => {
    if (!roomRef) return;
    await setDoc(
      roomRef,
      {
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const submitAnswer = async (key, image) => {
    if (!roomRef) return;
    await updateDoc(roomRef, {
      [`submissions.${key}`]: image,
      updatedAt: serverTimestamp(),
    });
  };

  const resetRoom = async () => {
    if (!roomRef) return;
    await setDoc(roomRef, {
      ...makeDefaultRoom(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  };

  if (!hasFirebaseConfig) return <SetupError />;
  if (loadError) {
    return (
      <main className="page">
        <div className="player-container">
          <section className="card setup-error">
            <AlertTriangle size={28} />
            <div>
              <h1>Firestore接続エラー</h1>
              <p>{loadError}</p>
            </div>
          </section>
        </div>
      </main>
    );
  }
  if (!room) return <LoadingScreen roomId={roomId} />;

  if (role === "player") {
    return (
      <PlayerView
        room={room}
        playerIndex={Number(player) || 1}
        submitAnswer={submitAnswer}
      />
    );
  }

  if (role === "public") {
    return <PublicView room={room} />;
  }

  return (
    <HostView
      room={room}
      roomId={roomId}
      patchRoom={patchRoom}
      resetRoom={resetRoom}
    />
  );
}
