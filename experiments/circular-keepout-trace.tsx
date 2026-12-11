// Reproduction for https://github.com/tscircuit/checks.
// The 0.2 mm trace clears the 2 mm circle by 0.37 mm at its nearest point.
// Native DRC reports an overlap because (1.75, 1.75) is inside the bounding square.
export default function CircularKeepoutTrace() {
  return <board width="12mm" height="8mm" routeRemaining={false}
    minTraceWidth={0.2} minTraceToPadEdgeClearance={0.17}>
    <keepout shape="circle" radius={2} pcbX={0} pcbY={0} layers={["top"]} />
    <chip name="A" pcbX={1.75} pcbY={1.75} footprint={
      <footprint><smtpad shape="circle" radius={0.14} portHints={["pin1"]} /></footprint>
    } />
    <chip name="B" pcbX={4} pcbY={1.75} footprint={
      <footprint><smtpad shape="circle" radius={0.14} portHints={["pin1"]} /></footprint>
    } />
    <trace from=".A > .pin1" to=".B > .pin1" thickness={0.2}
      pcbPath={[{ x: 1.125, y: 0 }]} />
  </board>
}
