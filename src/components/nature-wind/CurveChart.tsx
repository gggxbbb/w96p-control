import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';

export function CurveChart({ points }: { points: number[] }) {
  const data = points.map((v, i) => ({ idx: i, value: v }));
  return (
    <ResponsiveContainer width="100%" height={128} minWidth={0}>
      <LineChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
        <CartesianGrid stroke="var(--line)" strokeDasharray="2 3" />
        <XAxis dataKey="idx" hide domain={[0, 127]} />
        <YAxis hide domain={[0, 100]} />
        <Line
          type="linear"
          dataKey="value"
          stroke="var(--accent)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
