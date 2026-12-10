import type { DiodeProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["cathode", "neg"],
  pin2: ["anode", "pos"]
} as const

export const SMF6_0A = (props: DiodeProps) => {
  return (
    <diode
      pinLabels={pinLabels}
      supplierPartNumbers={{ jlcpcb: ["C19077499"] }}
      manufacturerPartNumber="SMF6.0A"
      footprint="smdpads2_p3.27mm_pw1.2mm_ph1.2mm_cyw4.97mm_cyh2.3mm"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C19077499.obj?uuid=d3ea67013c27406dbdf25a993737fb84",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C19077499.step?uuid=d3ea67013c27406dbdf25a993737fb84",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 0, y: 0, z: 0.09 },
      }}
      {...props}
    />
  )
}