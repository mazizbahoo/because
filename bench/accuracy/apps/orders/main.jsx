import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useReducer, useState } from 'react';

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const STATUS = { shipped: 'On its way', pending: 'Waiting for stock', delivered: 'Arrived' };

function reducer(state, action) {
  switch (action.type) {
    case 'loaded': return { ...state, ...action.data, loading: false };
    case 'sort': return { ...state, orders: [...state.orders].sort((a, b) => b.amount - a.amount) };
    default: return state;
  }
}

function Row({ order, onOpen }) {
  return (
    <tr id={order.id}>
      <td className="id"><button onClick={() => onOpen(order.id)}>{order.id}</button></td>
      <td className="customer">{order.customer.name}, {order.customer.city}</td>
      <td className="placed">{day(order.placed)}</td>
      <td className="status">{STATUS[order.status]}</td>
      <td className="items">{order.items} {order.items === 1 ? 'item' : 'items'}</td>
      <td className="amount">{euros.format(order.amount / 100)}</td>
    </tr>
  );
}

function Detail({ order }) {
  const subtotal = order.lines.reduce((n, l) => n + l.qty * l.unit, 0);
  return (
    <aside>
      <h2>Order {order.id}</h2>
      <p id="carrier">Sent with {order.carrier}</p>
      <p id="tracking">{order.tracking}</p>
      <a id="email" href={`mailto:${order.email}`}>{order.email}</a>
      <p id="discount">{order.discount * 100}% off</p>
      <p id="note">{order.note ?? 'No note'}</p>
      <ul>{order.lines.map((l) => <li key={l.sku}><b>{l.name}</b> <i>× {l.qty}</i></li>)}</ul>
      <p id="due">{euros.format((subtotal * (1 - order.discount)) / 100)}</p>
    </aside>
  );
}

function App() {
  const [state, dispatch] = useReducer(reducer, { loading: true, orders: [] });
  const [open, setOpen] = useState(null);
  useEffect(() => {
    fetch('/api/bench/orders').then((r) => r.json()).then((data) => dispatch({ type: 'loaded', data }));
  }, []);
  const sum = useMemo(() => state.orders.reduce((n, o) => n + o.amount, 0), [state.orders]);
  const show = (id) => fetch(`/api/bench/orders/${id}`).then((r) => r.json()).then(setOpen);
  if (state.loading) return <p>Loading</p>;
  return (
    <main>
      <h1>Orders</h1>
      <p id="paging">Page {state.page} of {state.pages}</p>
      <p id="total">{state.total} orders in all</p>
      <p id="sum">{euros.format(sum / 100)}</p>
      <button id="sort" onClick={() => dispatch({ type: 'sort' })}>Largest first</button>
      <table><tbody>{state.orders.map((o) => <Row key={o.id} order={o} onOpen={show} />)}</tbody></table>
      {open && <Detail order={open} />}
    </main>
  );
}
createRoot(document.querySelector('#app')).render(<App />);
