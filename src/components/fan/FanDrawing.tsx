import { useId } from 'react';

export function FanDrawing() {
  const id = useId();
  const paint = (name: string) => 'url(#' + id + name + ')';
  return <svg className="fan-drawing" viewBox="0 0 480 460" aria-hidden="true">
    <defs>
      <linearGradient id={id + 'shell'} x1=".18" x2=".75" y2="1">
        <stop stopColor="#fff"/><stop offset=".5" stopColor="#e7f1ef"/><stop offset="1" stopColor="#bdd5d4"/>
      </linearGradient>
      <linearGradient id={id + 'side'} x2=".3" y2="1">
        <stop stopColor="#d2e7e4"/><stop offset=".55" stopColor="#94b8b6"/><stop offset="1" stopColor="#547f82"/>
      </linearGradient>
      <linearGradient id={id + 'blade'} x1=".8" y1=".1" x2=".3" y2="1">
        <stop stopColor="#9bedde"/><stop offset=".45" stopColor="#3bb8af"/><stop offset="1" stopColor="#16787e"/>
      </linearGradient>
      <radialGradient id={id + 'well'}><stop stopColor="#316e72"/><stop offset="1" stopColor="#103b43"/></radialGradient>
      <radialGradient id={id + 'shadow'}><stop stopColor="#194f53" stopOpacity=".34"/><stop offset="1" stopColor="#194f53" stopOpacity="0"/></radialGradient>
    </defs>
    <g fill="none" stroke="currentColor" opacity=".18">
      <circle cx="237" cy="196" r="185" strokeDasharray="1 7"/>
      <circle cx="237" cy="196" r="176"/>
      {[0, 90, 180, 270].map(a => <path key={a} transform={`rotate(${a} 237 196)`} d="M237 7v23m-5-11h10"/>)}
    </g>
    <ellipse cx="253" cy="416" rx="185" ry="26" fill={paint('shadow')}/>
    <path d="M133 395q0-22 115-22t115 22v11c0 33-230 33-230 0Z" fill={paint('side')}/>
    <ellipse cx="248" cy="395" rx="115" ry="23" fill={paint('shell')} stroke="#f4ffff"/>
    <path d="M225 278h52l-6 112c-1 8-43 10-45 1Z" fill={paint('side')}/>
    <path d="M225 296h32l-1 98c-9 2-30 0-30-4Z" fill={paint('shell')}/>
    <g transform="translate(242 195) rotate(-9) scale(.95 1)">
      <circle cx="17" cy="3" r="154" fill={paint('side')}/>
      <circle r="156" fill={paint('shell')} stroke="#fff" strokeWidth="2"/>
      <circle r="145" fill={paint('side')}/>
      <circle r="142" fill={paint('well')}/>
      {Array.from({ length: 7 }, (_, i) =>
        <g key={i} transform={`rotate(${i * 360 / 7})`}>
          <path d="M-12-16C-78-74-36-137 15-134C33-133 68-120 61-107C43-74 21-24 10-10Z" fill={paint('blade')}/>
          <path d="M-32-51C-48-99-8-133 24-130" fill="none" stroke="#c0fff4" strokeWidth="2" opacity=".65"/>
        </g>)}
      {[47, 79, 111, 137].map(r =>
        <circle key={r} r={r} stroke="#e3f6f1" opacity=".66" fill="none" strokeWidth="2.5"/>)}
      {Array.from({ length: 42 }, (_, i) =>
        <path key={i} transform={`rotate(${i * 360 / 42})`} d="M0-31Q27-81 0-143" fill="none"
          stroke="#e1f4ef" strokeWidth={i % 3 === 0 ? 3.8 : 2.5} opacity=".94"/>)}
      <circle r="142" fill="none" stroke="#f8fffc" strokeWidth="4"/>
      <circle r="38" fill={paint('side')}/>
      <circle cx="-1" cy="-2" r="35.5" fill={paint('shell')}/>
      <g stroke="#297578" strokeWidth="3.6" strokeLinecap="round" fill="none">
        <path d="M-15-5h20c9 0 7-11 0-9M-18 2h32M-11 9h11c8 0 6 9 1 8"/>
      </g>
    </g>
    <ellipse cx="211" cy="400" rx="16" ry="4" fill="#81a9aa"/>
    <ellipse cx="211" cy="398" rx="16" ry="4" fill="#f8fffc"/>
    {[258, 268, 278, 288].map(x => <ellipse key={x} cx={x} cy="403" rx="2.5" ry="1.4" fill="#498285"/>)}
  </svg>;
}
