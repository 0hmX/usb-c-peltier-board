// Samsung MLCC Product Manual §5-4: 1005 reflow lands, 0.40 mm gap and 0.45 mm land length.
export const footprint0402 = (height: number) => <footprint>
  <smtpad portHints={["pin1", "pos"]} pcbX={-0.425} pcbY={0} width={0.45} height={height} shape="rect" solderMaskMargin={0.05} solderPasteMargin={0} />
  <smtpad portHints={["pin2", "neg"]} pcbX={0.425} pcbY={0} width={0.45} height={height} shape="rect" solderMaskMargin={0.05} solderPasteMargin={0} />
  <courtyardoutline outline={[{x:-0.75,y:-0.4},{x:0.75,y:-0.4},{x:0.75,y:0.4},{x:-0.75,y:0.4},{x:-0.75,y:-0.4}]} />
</footprint>
