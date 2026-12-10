import type { CapacitorProps } from "@tscircuit/props"
import { footprint0402 } from "./footprint-0402"

type Props = Omit<CapacitorProps, "capacitance">

// https://product.samsungsem.com/mlcc/CL05B104KB5NNN.do
export const Capacitor100nF0402 = (props: Props) => <capacitor
  capacitance="100nF" maxVoltageRating="50V" manufacturerPartNumber="CL05B104KB5NNNC"
  supplierPartNumbers={{ jlcpcb: ["C960916"] }} footprint={footprint0402(0.55)} {...props} />
