import type { ChipProps } from "@tscircuit/props"

export const linkPinNames = {
  pin1: "GND_A", pin2: "AUX_5V", pin3: "PWR_SDA", pin4: "PWR_SCL", pin5: "GND_B",
  pin6: "LOOP_OUT", pin7: "LOOP_BACK", pin8: "LINK_PRESENT_N",
  pin9: "CH1_EN", pin10: "CH1_DIR", pin11: "CH1_PWM", pin12: "CH1_FAULT_N",
  pin13: "CH2_EN", pin14: "CH2_DIR", pin15: "CH2_PWM", pin16: "CH2_FAULT_N",
  pin17: "FAN_PWM", pin18: "FAN_TACH_N", pin19: "KEEPALIVE", pin20: "INTERLOCK_OK_N",
} as const

export const B20B_PADSS_1F_LF__SN_ = (props: ChipProps<typeof linkPinNames>) => {
  return (
    <chip
      pinLabels={linkPinNames}
      pinAttributes={{ pin1: { requiresGround: true }, pin5: { requiresGround: true },
        pin2: { providesPower: true, providesVoltage: "5V" } }}
      supplierPartNumbers={{
  "jlcpcb": [
    "C2983877"
  ]
}}
      manufacturerPartNumber="B20B-PADSS-1F(LF)(SN)"
      footprint={<footprint insertionDirection="from_above">
        <hole pcbX="9.69996155mm" pcbY="-2.30005255mm" diameter="1.3000228mm" />
<platedhole  portHints={["pin20"]} pcbX="-9.59997445mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin19"]} pcbX="-9.59997445mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin18"]} pcbX="-7.59997845mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin17"]} pcbX="-7.59997845mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin16"]} pcbX="-5.59998245mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin15"]} pcbX="-5.59998245mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin14"]} pcbX="-3.59998645mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin13"]} pcbX="-3.59998645mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin12"]} pcbX="-1.59999045mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin11"]} pcbX="-1.59999045mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin10"]} pcbX="0.40000555mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin9"]} pcbX="0.40000555mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin8"]} pcbX="2.40000155mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin7"]} pcbX="2.40000155mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin6"]} pcbX="4.39999755mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin5"]} pcbX="4.39999755mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin4"]} pcbX="6.39999355mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin3"]} pcbX="6.39999355mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin2"]} pcbX="8.39998955mm" pcbY="2.20006545mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<platedhole  portHints={["pin1"]} pcbX="8.39998955mm" pcbY="0.20006945mm" outerDiameter="1.499997mm" holeDiameter="0.7999984mm" shape="circle" />
<silkscreenpath route={[{"x":-11.199996649999889,"y":4.900110850000033},{"x":-11.199996649999889,"y":-3.5998213499999565},{"x":-3.1999872500000492,"y":-3.5998213499999565},{"x":-3.1999872500000492,"y":-3.999871349999921}]} />
<silkscreenpath route={[{"x":10.000011750000112,"y":-3.0876811499999803},{"x":10.000011750000112,"y":-3.5998213499999565},{"x":1.9812063500000932,"y":-3.5998213499999565},{"x":1.9812063500000932,"y":-4.199845550000077}]} />
<silkscreenpath route={[{"x":-11.199996649999889,"y":4.900110850000033},{"x":10.000011750000112,"y":4.900110850000033},{"x":10.000011750000112,"y":-1.5123223499999767}]} />
<silkscreenpath route={[{"x":10.399985549999883,"y":-2.767742750000025},{"x":10.399985549999883,"y":-4.199845550000077},{"x":-11.599970449999887,"y":-4.199845550000077},{"x":-11.599970449999887,"y":5.300160850000111}]} />
<silkscreenpath route={[{"x":-11.599970449999887,"y":5.300160850000111},{"x":10.399985549999883,"y":5.300160850000111},{"x":10.399985549999883,"y":-1.8321845499999654}]} />
<silkscreentext text="{NAME}" pcbX="-0.50017045mm" pcbY="6.30013545mm" anchorAlignment="center" fontSize="1mm" />
<fabricationnotepath route={[{"x":-11.599970449999887,"y":5.300135449999971},{"x":10.39998555000011,"y":5.300135449999971},{"x":10.39998555000011,"y":-4.199845549999964},{"x":2.000002350000159,"y":-4.199845549999964},{"x":2.000002350000159,"y":-3.699846550000075},{"x":9.899986549999994,"y":-3.699846550000075},{"x":9.899986549999994,"y":4.900136249999946},{"x":-11.199971249999976,"y":4.900136249999946},{"x":-11.199971249999976,"y":-3.5998467499999833},{"x":-3.1999872500000492,"y":-3.5998467499999833},{"x":-3.1999872500000492,"y":-4.199845549999964},{"x":-11.599970449999887,"y":-4.199845549999964},{"x":-11.599970449999887,"y":-3.5998467499999833},{"x":-11.599970449999887,"y":5.300135449999971}]} strokeWidth="0mm" isFilled hasStroke={false} />
<courtyardoutline outline={[{"x":-11.854974249999941,"y":5.535047849999955},{"x":10.654963950000138,"y":5.535047849999955},{"x":10.654963950000138,"y":-4.464933149999979},{"x":-11.854974249999941,"y":-4.464933149999979},{"x":-11.854974249999941,"y":5.535047849999955}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C2983877.obj?uuid=b63ec4e9d00246e999827a06173dc84e",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C2983877.step?uuid=b63ec4e9d00246e999827a06173dc84e",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0.6050046500000157, y: -0.9850573499999884, z: 0.09999300000000044 },
      }}
      {...props}
    />
  )
}