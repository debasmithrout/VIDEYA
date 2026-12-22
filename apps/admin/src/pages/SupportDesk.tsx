import { useState } from 'react';

// Presentation only. Do not mount with records until the server authorizes
// role, assignment and field scope. No contact, payment or address fields.
type CaseSummary = {
  reference: string;
  topic: string;
  assignedToMe: boolean;
  callbackRequested: boolean;
  orderReference?: string;
  messages: readonly { sender: string; text: string }[];
  history: readonly string[];
};

export function SupportDesk({ cases }: { cases?: readonly CaseSummary[] }) {
  const [queue, setQueue] = useState('Open tickets');
  const [reference, setReference] = useState('');
  if (!cases) return <section role="status" className="p-6">
    <h1 className="text-2xl font-semibold">Support unavailable</h1>
    <p>Ticket and callback services require authorized support access.</p>
  </section>;
  const visible = cases.filter(item => queue === 'Assigned to me' ? item.assignedToMe :
    queue === 'Callback queue' ? item.callbackRequested : true);
  const selected = visible.find(item => item.reference === reference);
  return <section className="p-4 space-y-4 [overflow-wrap:anywhere]">
    <h1 className="text-2xl font-semibold">Support overview</h1>
    <div className="flex flex-wrap gap-2">
      {['Open tickets','Assigned to me','Callback queue'].map(name =>
        <button key={name} aria-pressed={name === queue}
          className="border rounded-lg p-3 aria-pressed:bg-blue-700 aria-pressed:text-white"
          onClick={() => { setQueue(name); setReference(''); }}>{name}</button>)}
    </div>
    <div className="grid gap-5 lg:grid-cols-3">
      <div>
        {visible.map(item => <button key={item.reference} className="block w-full text-left p-3 border-b"
          aria-pressed={selected === item} onClick={() => setReference(item.reference)}>
          {item.reference} · {item.topic}
        </button>)}
        {!visible.length && <p>No tickets in this queue.</p>}
      </div>
      {selected && <article key={selected.reference} className="space-y-3 lg:col-span-2">
        <h2 className="font-bold">{selected.topic} · {selected.orderReference}</h2>
        <ol>{selected.messages.map((message,i) => <li key={i}><strong>{message.sender}</strong> {message.text}</li>)}</ol>
        <details><summary>Case history</summary>{selected.history.map((line,i) => <p key={i}>{line}</p>)}</details>
        <p>Assignment, notes, calls, AI drafts and resolution are unavailable.</p>
      </article>}
    </div>
  </section>;
}
