function ModuleParts({ label, schY }: { label: string; schY: number }) {
  return (
    <>
      <resistor name="R1" resistance="1k" footprint="0603" schY={schY} />
      <pinheader name="J1" pinCount={1} schFacingDirection="right" pcbY={-4} schX={-2} schY={schY} />
      <pinheader name="J2" pinCount={1} schFacingDirection="left" pcbY={4} schX={2} schY={schY} />
      <trace name="INPUT" from=".J1 > .pin1" to=".R1 > .pin1" />
      <trace name="OUTPUT" from=".R1 > .pin2" to=".J2 > .pin1" />
      <silkscreentext text={label} pcbY={11} fontSize={1.5} />
    </>
  )
}

export default function Rev2Panel() {
  return (
    <panel
      width={118}
      height={78}
      layoutMode="none"
      panelizationMethod="tab-routing"
      boardGap={2}
      tabWidth={2}
      tabLength={5}
      mouseBites
    >
      <board name="power" width={45} height={60} pcbX={-29.5} pcbY={0}>
        <schematicsheet name="Panel modules" />
        <ModuleParts label="POWER" schY={4} />
      </board>
      <board name="control" width={40} height={40} pcbX={15} pcbY={0}>
        <ModuleParts label="CONTROL" schY={0} />
      </board>
      <board name="sensor" width={15} height={40} pcbX={44.5} pcbY={0}>
        <ModuleParts label="SENSOR" schY={-4} />
      </board>
      <fiducial name="FID1" padDiameter={1} pcbX={-55.15} pcbY={-35.15} />
      <fiducial name="FID2" padDiameter={1} pcbX={55.15} pcbY={-35.15} />
      <fiducial name="FID3" padDiameter={1} pcbX={-55.15} pcbY={35.15} />
      <hole diameter={2} pcbX={-49} pcbY={-35.15} />
      <hole diameter={2} pcbX={49} pcbY={-35.15} />
      <hole diameter={2} pcbX={-49} pcbY={35.15} />
      <hole diameter={2} pcbX={49} pcbY={35.15} />
    </panel>
  )
}
