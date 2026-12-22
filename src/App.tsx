import { useEffect, useState } from 'react';
import SquirrelStage from './components/SquirrelStage';
import { useSimMascot } from './hooks/useSimMascot';
import { MODELS, useModelUrl } from './sim/models';
import type { AnimName, MouthStyle, OutfitName, Squirrel } from './sim/squirrel.js';

const ANIMS: { name: AnimName; label: string }[] = [
  { name: 'SIM_Idle', label: 'Idle' },
  { name: 'SIM_Wave', label: 'Wave' },
  { name: 'SIM_Walk', label: 'Walk' },
  { name: 'SIM_Cheer', label: 'Cheer' },
  { name: 'SIM_Point', label: 'Point' },
  { name: 'SIM_Nod', label: 'Nod' },
  { name: 'SIM_Shrug', label: 'Shrug' },
  { name: 'SIM_Curious', label: 'Curious' },
  { name: 'SIM_Think', label: 'Think' },
  { name: 'SIM_Shy', label: 'Shy' },
  { name: 'SIM_Sleep', label: 'Sleep' },
  { name: 'SIM_Wai', label: 'Sawasdee' },
  { name: 'SIM_MiniHeart', label: 'Mini heart' },
  { name: 'SIM_Eat', label: 'Eat acorn' },
  { name: 'SIM_Ultra', label: 'Ultraman' },
  { name: 'SIM_TailFlick', label: 'Tail flick' },
  { name: 'SIM_SixSeven', label: '6-7' },
  { name: 'SIM_Prowl', label: 'On all fours' },
  { name: 'SIM_Scamper', label: 'Scamper' },
];

export default function App() {
  const stageUrl = useModelUrl(MODELS.full);
  const [sim, setSim] = useState<Squirrel | null>(null);
  const [current, setCurrent] = useState<AnimName>('SIM_Idle');
  const [mouth, setMouth] = useState<MouthStyle>('auto');
  const [outfit, setOutfit] = useState<OutfitName>('auto');
  const [message, setMessage] = useState('สวัสดีครับ! ยินดีต้อนรับสู่ SIM');
  const greet = useSimMascot();

  // say hello once, shortly after the page opens
  useEffect(() => {
    const t = setTimeout(() => greet('สวัสดีครับ! ยินดีต้อนรับสู่ SIM', { anim: 'SIM_Wave' }), 1500);
    return () => clearTimeout(t);
  }, [greet]);

  // keep the buttons in step when a one-shot (Wave, Cheer) returns to Idle
  useEffect(() => {
    if (!sim) return;
    const id = setInterval(() => sim.current && setCurrent(sim.current), 200);
    return () => clearInterval(id);
  }, [sim]);

  return (
    <div className="page">
      <header>
        <h1>SIM Squirrel</h1>
        <p>Click the ground and SIM walks there. Drag to orbit, scroll to zoom. The squirrel in the corner is the greeting widget.</p>
      </header>

      <section className="stage-wrap">
        {stageUrl && <SquirrelStage className="stage" modelUrl={stageUrl} outfit={outfit} onReady={setSim} />}
        {!sim && <div className="stage-loading">Loading squirrel…</div>}
        <div className="controls">
          {ANIMS.map((a) => (
            <button
              key={a.name}
              className={current === a.name ? 'on' : ''}
              disabled={!sim}
              onClick={() => {
                sim?.play(a.name);
                setCurrent(a.name);
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="controls mouth">
          {(['auto', 'smile', 'grin'] as MouthStyle[]).map((m) => (
            <button
              key={m}
              className={mouth === m ? 'on' : ''}
              disabled={!sim}
              onClick={() => {
                sim?.setMouth(m);
                setMouth(m);
              }}
            >
              {m === 'auto' ? 'Mouth: auto' : m === 'smile' ? 'Smile' : 'Open grin'}
            </button>
          ))}
        </div>
        <div className="controls mouth">
          {(['auto', 'christmas', 'none'] as OutfitName[]).map((o) => (
            <button key={o} className={outfit === o ? 'on' : ''} onClick={() => setOutfit(o)}>
              {o === 'auto' ? 'Outfit: by date' : o === 'christmas' ? 'Christmas' : 'Everyday'}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <strong>Greeting widget</strong>
        <div className="row">
          <input value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message" />
        </div>
        <div className="row">
          <button className="primary" onClick={() => greet(message, { anim: 'SIM_Wave', duration: 4500 })}>
            Greet with a wave
          </button>
          <button onClick={() => greet(message, { anim: 'SIM_Cheer', duration: 3500 })}>Greet with a cheer</button>
        </div>
      </section>
    </div>
  );
}
