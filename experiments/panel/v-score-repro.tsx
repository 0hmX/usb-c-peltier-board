export default function VScoreRepro() {
  return (
    <panel
      width={90}
      height={80}
      layoutMode="none"
      panelizationMethod="tab-routing"
      vScore
    >
      <board name="left" width={40} height={60} pcbX={-20} pcbY={0} />
      <board name="right" width={40} height={60} pcbX={20} pcbY={0} />
    </panel>
  )
}
