import { useEffect, useState } from 'react';

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

function MugRow({ mug, onPick }) {
  return (
    <li>
      <button onClick={() => onPick(mug.id)}>{mug.name}</button> <span className="price">{money(mug.price)}</span>
    </li>
  );
}

function MugDetail({ mug }) {
  return (
    <section id="detail">
      <h2>{mug.name}</h2>
      <p id="cost">{money(mug.price)}</p>
      <p id="colour">Glaze: {mug.colour}</p>
    </section>
  );
}

export function App() {
  const [mugs, setMugs] = useState([]);
  const [detail, setDetail] = useState(null);
  useEffect(() => {
    async function loadMugs() {
      const response = await fetch('/api/mugs');
      setMugs((await response.json()).items);
    }
    loadMugs();
  }, []);
  async function pick(id) {
    const response = await fetch(`/api/mug/${id}`);
    setDetail(await response.json());
  }
  return (
    <main>
      <h1>Mugs</h1>
      <ul>{mugs.map((m) => <MugRow key={m.id} mug={m} onPick={pick} />)}</ul>
      {detail && <MugDetail mug={detail} />}
    </main>
  );
}
