# Writes questions.json and later.json, the test questions of @anu/search. Run it with: python3 make-questions.py
# It is kept so that the expected numbers can be checked: each one is plain arithmetic written out here,
# independent of the TypeScript code it tests. Nothing runs it during the tests.
#
# PART 1, questions.json: written BEFORE the code that answers them. Do not change these to fit the code.
# Every expected number below is plain arithmetic written out here, independent of the TypeScript code it tests.
import json, math, os

Q = []
def add(group, q, status, topic=None, ctx=None, values=None, says=None, pins=None, acts=None, sources=None, related=None, texts=None, lacks=None):
    e = {"group": group, "q": q, "status": status}
    if ctx: e["in"] = ctx
    if topic: e["topic"] = topic
    if values: e["values"] = values
    if texts: e["texts"] = texts
    if says: e["says"] = says
    if lacks: e["lacks"] = lacks
    if pins is not None: e["pins"] = pins
    if acts: e["acts"] = acts
    if sources: e["sources"] = sources
    if related: e["related"] = related
    Q.append(e)

A, C, U = "answer", "cannot", "unknown"
pi = math.pi

# ── Ohm's law and power ─────────────────────────────────────────────
g = "ohm"
add(g, "what is the current through a 220 ohm resistor at 5 V", A, "sum", values={"amps": 5/220, "watts": 5*5/220}, sources=["Ohm"])
add(g, "5V and 1k, what current flows?", A, "sum", values={"amps": 5/1000})
add(g, "voltage across 4k7 with 2mA", A, "sum", values={"volts": 4700*0.002})
add(g, "what resistance do i need for 12 V and 0.5 A", A, "sum", values={"ohms": 12/0.5})
add(g, "ohms law 9v 20mA", A, "sum", values={"ohms": 9/0.02, "watts": 9*0.02})
add(g, "power of a 100 ohm resistor with 9 volts", A, "sum", values={"watts": 9*9/100, "amps": 9/100})
add(g, "how much power does a 1k resistor take at 20mA", A, "sum", values={"watts": 0.02*0.02*1000, "volts": 0.02*1000})
add(g, "a 60 W lamp on 230 V takes how much current", A, "sum", values={"amps": 60/230, "ohms": 230*230/60})
add(g, "what is ohm's law", A, "sum", says=["V = I × R"])
add(g, "current through 0 ohm at 5V", C, "sum")
add(g, "what is the current through a 10k resistor", C, "sum", says=["voltage"])
add(g, "ohms law with 5 V and 3 V", C, "sum")
add(g, "resistor ka current kitna hoga 5V aur 1k par", A, "sum", values={"amps": 5/1000})
add(g, "kitna current flow hoga 12v me 100 ohm se", A, "sum", values={"amps": 12/100})
add(g, "calculate power when voltage is 12V and current is 2A", A, "sum", values={"watts": 12*2, "ohms": 12/2})
add(g, "what is the voltage if current is 20 MA and resistance is 100 ohm", C, "sum", says=["mA"])
add(g, "power dissipated in 47R at 1.5V", A, "sum", values={"watts": 1.5*1.5/47})
add(g, "how many watts is 5 volts times 2 amps", A, "sum", values={"watts": 5*2})
add(g, "220E resistor at 9V current?", A, "sum", values={"amps": 9/220})
add(g, "what current for 2M2 at 230V", A, "sum", values={"amps": 230/2.2e6})
add(g, "what is the current through a 5 parsec resistor at 5v", U)

# ── LED resistor ────────────────────────────────────────────────────
# Forward voltages are the ones Anu's simulator uses (packages/sim/vendor/bredbord/engine/parts.ts, LED_VF):
# red 1.64, yellow 2.0, green 2.1, blue 2.9, white 2.9. The resistor is the first E12 value that is not smaller.
g = "led"
add(g, "what resistor for a red led on 5v", A, "sum", values={"exact": (5-1.64)/0.02, "resistor": 180, "current": (5-1.64)/180, "power": (5-1.64)**2/180, "resistor-10mA": 390}, says=["1.64 V"], sources=["simulator"])
add(g, "resistor for blue LED with 9V supply at 20mA", A, "sum", values={"exact": (9-2.9)/0.02, "resistor": 330, "current": (9-2.9)/330, "power": (9-2.9)**2/330})
add(g, "which resistor should I use for a green led at 12 volts and 10 mA", A, "sum", values={"exact": (12-2.1)/0.01, "resistor": 1000, "current": (12-2.1)/1000, "power": (12-2.1)**2/1000})
add(g, "led resistor 5V 2V 20mA", A, "sum", values={"exact": (5-2)/0.02, "resistor": 150, "current": 3/150, "power": 3*3/150})
add(g, "white led 3.3V resistor value", A, "sum", values={"exact": (3.3-2.9)/0.02, "resistor": 22, "current": (3.3-2.9)/22, "resistor-10mA": 47})
add(g, "resistor for yellow led on 3v at 15mA", A, "sum", values={"exact": (3-2.0)/0.015, "resistor": 68, "current": 1/68, "power": 1/68})
add(g, "what resistor for a red led on 1.5v", C, "sum", says=["1.64 V"])
add(g, "what resistor for an led", C, "sum", says=["supply voltage"])
add(g, "resistor for led on 5v", C, "sum", says=["colour"])
add(g, "what resistor for an orange led on 5v", C, "sum", says=["red, yellow, green, blue and white"])
add(g, "red led ke liye 5v par kaun sa resistor lagega", A, "sum", values={"resistor": 180})
add(g, "resister for red led at 9 volt", A, "sum", values={"exact": (9-1.64)/0.02, "resistor": 390, "current": (9-1.64)/390, "resistor-10mA": 820})
add(g, "what resistor for two red leds in series on 9v", U)
add(g, "resistor for red led on 5 A", C, "sum", says=["supply voltage"])
add(g, "which resistor is required for green LED with 5V and 2.2V forward voltage at 15mA", A, "sum", values={"exact": (5-2.2)/0.015, "resistor": 220, "current": (5-2.2)/220})
add(g, "resistor for red led on 5v at 0mA", C, "sum")

# ── Voltage divider ─────────────────────────────────────────────────
g = "divider"
add(g, "voltage divider 9v 10k 4k7", A, "sum", values={"out": 9*4700/14700, "top": 9*10000/14700, "amps": 9/14700})
add(g, "what is the output of a voltage divider with 5V, 1k and 2k", A, "sum", values={"out": 5*2000/3000, "top": 5*1000/3000})
add(g, "divider of 12 V with 10k and 10k", A, "sum", values={"out": 6, "top": 6})
add(g, "potential divider 3.3v 2k2 3k3", A, "sum", values={"out": 3.3*3300/5500, "top": 3.3*2200/5500})
add(g, "voltage divider formula", A, "sum", says=["R2 / (R1 + R2)"])
add(g, "voltage divider 9v 10k", C, "sum", says=["two resistors"])
add(g, "voltage divider with 5V 10k and 100nF", C, "sum")
add(g, "voltage divider 5v 10k 20k ka output kitna hai", A, "sum", values={"out": 5*20000/30000})
add(g, "voltage divider 9v 0 ohm 0 ohm", C, "sum")

# ── RC ──────────────────────────────────────────────────────────────
g = "rc"
add(g, "rc time constant of 10k and 100n", A, "sum", values={"tau": 10e3*100e-9, "cutoff": 1/(2*pi*10e3*100e-9)})
add(g, "time constant 1k 1uF", A, "sum", values={"tau": 1e3*1e-6, "cutoff": 1/(2*pi*1e3*1e-6)})
add(g, "cut-off frequency of 4k7 and 10nF", A, "sum", values={"cutoff": 1/(2*pi*4700*10e-9), "tau": 4700*10e-9})
add(g, "what is the cutoff frequency of an RC filter with 1.5k and 220nF", A, "sum", values={"cutoff": 1/(2*pi*1500*220e-9), "tau": 1500*220e-9})
add(g, "rc time 10k 10mH", C, "sum", says=["capacit"])
add(g, "time constant of 100 ohm and 470 mfd", A, "sum", values={"tau": 100*470e-6, "cutoff": 1/(2*pi*100*470e-6)})
add(g, "how long does a 100uF capacitor take to charge through 10k", A, "sum", values={"tau": 100e-6*10e3, "five": 5*100e-6*10e3})
add(g, "rc filter 1k", C, "sum")
add(g, "low pass filter cutoff 16k 10n", A, "sum", values={"cutoff": 1/(2*pi*16e3*10e-9)})

# ── 555 ─────────────────────────────────────────────────────────────
# TI LM555 datasheet: f = 1.44 / ((RA + 2 RB) C), high = 0.693 (RA + RB) C, low = 0.693 RB C, one pulse = 1.1 R C.
g = "555"
add(g, "555 frequency with 1k, 10k and 10uF", A, "sum", values={"hertz": 1.44/((1e3+2*10e3)*10e-6), "high": 0.693*(1e3+10e3)*10e-6, "low": 0.693*10e3*10e-6, "duty": 100*(1e3+10e3)/(1e3+2*10e3)}, sources=["LM555"])
add(g, "astable 555 r1 4k7 r2 47k c 100n", A, "sum", values={"hertz": 1.44/((4700+2*47e3)*100e-9)})
add(g, "555 timer frequency 10k 100k 1uF", A, "sum", values={"hertz": 1.44/((10e3+2*100e3)*1e-6)})
add(g, "555 monostable 100k 10uF", A, "sum", values={"pulse": 1.1*100e3*10e-6})
add(g, "how long is the pulse of a 555 one shot with 47k and 22uF", A, "sum", values={"pulse": 1.1*47e3*22e-6})
add(g, "555 frequency 10k 10uF", C, "sum", says=["two resistors"])
add(g, "555 blink rate 1k 470k 1µF", A, "sum", values={"hertz": 1.44/((1e3+2*470e3)*1e-6)})
add(g, "what is the formula for 555 frequency", A, "sum", says=["1.44"])

# ── Op-amp gain ─────────────────────────────────────────────────────
g = "gain"
add(g, "gain of a non-inverting amplifier with 10k and 1k", A, "sum", values={"gain": 1+10e3/1e3})
add(g, "inverting amplifier gain rf 100k rin 10k", A, "sum", values={"gain-inverting": -100e3/10e3})
add(g, "op amp gain 47k and 4k7", A, "sum", values={"gain": 1+47e3/4700, "gain-inverting": -47e3/4700})
add(g, "opamp gain with rf = 22k and r1 = 2k2 non inverting", A, "sum", values={"gain": 1+22e3/2200})
add(g, "op-amp gain 10k", C, "sum", says=["two resistors"])
add(g, "non inverting gain 10k 0 ohm", C, "sum")
add(g, "how to calculate the gain of an op amp", A, "sum", says=["1 + Rf / R1"])

# ── Resistor colour code ────────────────────────────────────────────
# IEC 60062: black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9; gold ×0.1, silver ×0.01.
g = "colours"
add(g, "colour code of 4k7", A, "sum", texts={"bands4": "yellow, violet, red", "bands5": "yellow, violet, black, brown"}, sources=["IEC 60062"])
add(g, "color code for 220 ohm resistor", A, "sum", texts={"bands4": "red, red, brown", "bands5": "red, red, black, black"})
add(g, "resistor colour code 10k", A, "sum", texts={"bands4": "brown, black, orange", "bands5": "brown, black, black, red"})
add(g, "what are the colour bands of a 1M resistor", A, "sum", texts={"bands4": "brown, black, green", "bands5": "brown, black, black, yellow"})
add(g, "yellow violet red gold", A, "sum", values={"ohms": 47*100, "tolerance": 5})
add(g, "resistor with bands brown black orange gold", A, "sum", values={"ohms": 10*1000, "tolerance": 5})
add(g, "what is the value of red red brown", A, "sum", values={"ohms": 22*10})
add(g, "brown black black red brown resistor value", A, "sum", values={"ohms": 100*100, "tolerance": 1})
add(g, "colour code of 4.75k", A, "sum", texts={"bands5": "yellow, violet, green, brown"}, says=["5 bands"])
add(g, "green blue black gold", A, "sum", values={"ohms": 56*1, "tolerance": 5})
add(g, "pink purple red", U)
add(g, "colour code of 1.234k", C, "sum")
add(g, "red red gold gold", A, "sum", values={"ohms": 22*0.1, "tolerance": 5})
add(g, "resistor color code 0.47 ohm", A, "sum", texts={"bands4": "yellow, violet, silver"})
add(g, "brown black red ka value kya hai", A, "sum", values={"ohms": 10*100})
add(g, "colour code 47k 5%", A, "sum", texts={"bands4": "yellow, violet, orange, gold"})

# ── Series and parallel ─────────────────────────────────────────────
g = "joined"
add(g, "10k and 10k in parallel", A, "sum", values={"total": 1/(1/10e3+1/10e3)})
add(g, "parallel resistance of 1k, 2k2 and 4k7", A, "sum", values={"total": 1/(1/1000+1/2200+1/4700)})
add(g, "100 ohm 220 ohm 330 ohm in series", A, "sum", values={"total": 100+220+330})
add(g, "two capacitors 100nF and 220nF in parallel", A, "sum", values={"total": 100e-9+220e-9})
add(g, "10uF and 10uF in series", A, "sum", values={"total": 1/(1/10e-6+1/10e-6)})
add(g, "1k in parallel with 100nF", C, "sum")
add(g, "series of 4k7 and 5k6", A, "sum", values={"total": 4700+5600})
add(g, "parallel 100 and 220", C, "sum", says=["unit"])
add(g, "10mH and 22mH in series", A, "sum", values={"total": 10e-3+22e-3})
add(g, "resistors in parallel 1k 1k 1k 1k", A, "sum", values={"total": 1000/4})
add(g, "1k parallel", C, "sum")

# ── How values are written ──────────────────────────────────────────
g = "written"
add(g, "what does 4k7 mean", A, "sum", values={"value": 4.7*1000})
add(g, "what is 100n", A, "sum", values={"value": 100*1e-9})
add(g, "what is 2M2 in ohms", A, "sum", values={"value": 2.2*1e6})
add(g, "what is 4,7k", U)
add(g, "5v 220 ohm", U, related=["current"])

# ── Parts ───────────────────────────────────────────────────────────
g = "parts"
add(g, "what is a resistor", A, "part", says=["Limits current"], acts=["place:resistor"], sources=["Ohm's law"])
add(g, "what does a capacitor do", A, "part", says=["Stores charge"])
add(g, "what is an led", A, "part", says=["anode"], acts=["place:led", "example:led"])
add(g, "pins of the 555", A, "part", pins=["gnd", "trig", "out", "reset", "ctrl", "thr", "dis", "vcc"], sources=["LM555"])
add(g, "555 pinout", A, "part", pins=["gnd", "trig", "out", "reset", "ctrl", "thr", "dis", "vcc"])
add(g, "which pin of the led is the cathode", A, "part", says=["K (cathode"])
add(g, "what does the lm358 do", A, "part", says=["Two amplifiers"], acts=["example:amplifier"])
add(g, "pin diagram of 2n3904", A, "part", pins=["b", "c", "e"])
add(g, "what is the maximum current of the 2n3904", A, "part", says=["200 mA"], sources=["onsemi"])
add(g, "limits of the 1n4007", A, "part", says=["1 A limit"], sources=["Vishay"])
add(g, "what is a 7805", A, "part", says=["steady 5 V"])
add(g, "what is bc547", U, related=["2N3904"])
add(g, "what is an esp8266", U)
add(g, "what is a relay", U)
add(g, "what is a diode", A, "part", says=["1N4148", "1N4007", "Zener"])
add(g, "tell me about the potentiometer", A, "part", says=["sliding middle pin"])
add(g, "what is pot", A, "part", says=["sliding middle pin"])
add(g, "capacitor kya hota hai", A, "part", says=["Stores charge"])
add(g, "LED kya kaam karta hai", A, "part", says=["Lights when current"])
add(g, "what is a transister", A, "part", says=["2N3904", "2N3906"])
add(g, "list all parts", A, "part", says=["Resistor", "555 timer", "Arduino Uno"])
add(g, "what voltage does the 555 need", A, "part", says=["4.5 to 16 V"])
add(g, "what is the forward voltage of 1n4148", U, related=["1N4148"])
add(g, "what is the gain of the 2n3904", A, "part", says=["gain 150"], sources=["SPICE"])
add(g, "max voltage of irlz44n", A, "part", says=["55 V limit"])
add(g, "what is the hfe of bc547", U)
add(g, "resistor", A, "part", says=["Limits current"])
add(g, "what is the forward voltage of a red led", A, "part", says=["1.64 V"], sources=["simulator"])
add(g, "pins of the potentiometer", A, "part", pins=["1", "w", "2"])
add(g, "is the model of the dc motor checked", A, "part", says=["model only"])

# ── Boards ──────────────────────────────────────────────────────────
# The Uno's PWM pins are 3, 5, 6, 9, 10 and 11; I2C is on A4 and A5; SPI on 10 to 13; interrupts on 2 and 3.
g = "boards"
PWM = ["d3", "d5", "d6", "d9", "d10", "d11"]
add(g, "which pins of the arduino uno have pwm", A, "board", pins=PWM, sources=["pinout"])
add(g, "i2c pins of arduino uno", A, "board", pins=["a4", "a5"])
add(g, "spi pins on the nano", A, "board", pins=["d10", "d11", "d12", "d13"])
add(g, "which pins have interrupts on uno", A, "board", pins=["d2", "d3"])
add(g, "analog input pins of the nano", A, "board", pins=["a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7"])
add(g, "what can pin d13 do on the uno", A, "board", says=["SPI SCK"])
add(g, "uno me pwm pins kaun se hai", A, "board", pins=PWM)
add(g, "which pins have pwm", C, "board", says=["Which board"])
add(g, "which pins have pwm", A, "board", ctx="uno", pins=PWM, says=["Arduino Uno"])
add(g, "pwm pins of the testino", A, "board", pins=["d3", "d5", "d11"], sources=["Made-up"])
add(g, "what can pin a4 do on the testino one", A, "board", says=["SDA"])
add(g, "which pins of the testino are input only", A, "board", pins=["in9"])
add(g, "pwm pins on esp32", U)
add(g, "does pin d4 of the uno have pwm", A, "board", says=["No."])
add(g, "can d9 on the uno do pwm", A, "board", says=["Yes."])
add(g, "what is the arduino uno", A, "part", says=["14 digital pins"])
add(g, "flash memory of the testino", A, "board", says=["32 KB"])
add(g, "which pins of the raspberry pi pico have pwm", U)
add(g, "i2c pins", C, "board", ctx="no-boards", says=["Which board"])
add(g, "serial pins of the uno", A, "board", pins=["d0", "d1"])
add(g, "pin 13 of the uno", A, "board", says=["D13"])
add(g, "how much current can an uno pin give", A, "part", says=["20 mA from one pin"])
add(g, "analog pins of the uno", A, "board", pins=["a0", "a1", "a2", "a3", "a4", "a5"])
add(g, "which pins of the nano have i2c", A, "board", pins=["a4", "a5"])
add(g, "testino i2c pins", A, "board", pins=["a4", "a5"])
add(g, "which boards do you know", A, "board", says=["Testino One", "Arduino Uno", "Arduino Nano"])

# ── The open circuit ────────────────────────────────────────────────
# The "led" circuit: V1 = 9 V, R1 = 470 Ω, LED1 holds 1.8 V. So I = (9 − 1.8) / 470.
g = "circuit"
I = (9-1.8)/470
add(g, "what is the current through R1", A, "circuit", ctx="led", values={"amps": I}, acts=["show:r1"], sources=["simulator"])
add(g, "voltage across led1", A, "circuit", ctx="led", values={"volts": 1.8})
add(g, "what is the voltage across r1", A, "circuit", ctx="led", values={"volts": 9-1.8})
add(g, "power in R1", A, "circuit", ctx="led", values={"watts": (9-1.8)*I})
add(g, "what is R1", A, "circuit", ctx="led", says=["470 Ω"], values={"ohms": 470})
add(g, "current through R9", C, "circuit", ctx="led", says=["R9"])
add(g, "what is the current through R1", C, "circuit", ctx="led-off", says=["power"])
add(g, "R1 ka current kitna hai", A, "circuit", ctx="led", values={"amps": I})
add(g, "how many parts are in my circuit", A, "circuit", ctx="led", says=["4 parts"])
add(g, "what is R1 connected to", A, "circuit", ctx="led", says=["V1", "LED1"])
add(g, "current in led1", A, "circuit", ctx="led", values={"amps": I})
add(g, "voltage of V1", A, "circuit", ctx="led", says=["9 V"])
add(g, "what is the current through c1", C, "circuit", ctx="led", says=["C1"])
add(g, "what is the current through R1", C, "circuit", says=["R1"])

g = "faults"
add(g, "what is wrong with my circuit", A, "fault", ctx="led", says=["nothing wrong"])
add(g, "what is wrong with my circuit", A, "fault", ctx="fault", says=["LED1", "too much current", "R2"], acts=["show:led"], sources=["simulator"])
add(g, "is there any problem in my circuit", A, "fault", ctx="fault", says=["LED1", "too much current"])
add(g, "why is my led not glowing", A, "fault", ctx="backwards", says=["wrong way round", "LED1"], acts=["show:led"])
add(g, "mera led kyu nahi jal raha", A, "fault", ctx="backwards", says=["wrong way round", "LED1"])
add(g, "what is wrong with my circuit", C, "fault", says=["empty"])
add(g, "what is wrong with my circuit", C, "fault", ctx="led-off", says=["power"])
add(g, "what is wrong with r2", A, "fault", ctx="fault", says=["joined to nothing"], lacks=["too much current"])
add(g, "circuit me kya galat hai", A, "fault", ctx="fault", says=["LED1"])
add(g, "check my circuit", A, "fault", ctx="fault", says=["LED1"])

# ── Compiler errors ─────────────────────────────────────────────────
g = "code"
add(g, "what does the compiler error mean", A, "code", ctx="errors", says=["ledPin", "semicolon", "line 7"], acts=["go:code"], sources=["build"])
add(g, "why does my code not compile", A, "code", ctx="errors", says=["ledPin", "semicolon"])
add(g, "explain the error on line 12", A, "code", ctx="errors", says=["semicolon"], lacks=["ledPin"])
add(g, "what does the compiler error mean", C, "code", says=["Build"])
add(g, "mera code compile kyu nahi ho raha", A, "code", ctx="errors", says=["ledPin"])
add(g, "what does 'ledPin' was not declared in this scope mean", A, "code", ctx="errors", says=["not known here"], lacks=["semicolon"])
add(g, "what does expected ';' before '}' token mean", C, "code", says=["Build"])
add(g, "explain the error on line 99", C, "code", ctx="errors", says=["line 99"])

# ── How to do something in Anu ──────────────────────────────────────
g = "how"
add(g, "how do I draw a wire", A, "how", says=["W"], acts=["go:circuit"])
add(g, "how to rotate a part", A, "how", says=["Turn", "R"])
add(g, "how do i add a resistor", A, "how", says=["parts list"], acts=["place:resistor"])
add(g, "how to switch the power on", A, "how", says=["Power", "P"])
add(g, "how can I save my project", A, "how", says=["Ctrl+S"])
add(g, "how to undo", A, "how", says=["Ctrl+Z"])
add(g, "how do I measure voltage", A, "how", says=["Voltmeter"])
add(g, "how to use the oscilloscope", A, "how", says=["channel 1"])
add(g, "how do i upload my code to the board", A, "how", says=["Upload"])
add(g, "how to run my program", A, "how", says=["Run"])
add(g, "how to delete a part", A, "how", says=["Delete"])
add(g, "wire kaise banaye", A, "how", says=["W"])
add(g, "how do i open an example", A, "how", says=["Light an LED"], acts=["example:led"])
add(g, "how to change the value of a resistor", A, "how", says=["Details"])
add(g, "how do I change to the light theme", A, "how", says=["Light or dark colours"])
add(g, "how to hack wifi", U)
add(g, "where are the keyboard shortcuts", A, "how", says=["?"])
add(g, "how to zoom in", A, "how", says=["+"])
add(g, "how do I install a library", A, "how", says=["Board packs and libraries"])
add(g, "how do I measure current", A, "how", says=["Ammeter"])
add(g, "how to connect two parts", A, "how", says=["W"])
add(g, "how do I start the simulation", A, "how", says=["Power"])

# ── About Anu, and everything else ──────────────────────────────────
g = "other"
add(g, "are you an ai", A, "anu", says=["no AI model"])
add(g, "do you use the internet", A, "anu", says=["no internet"])
add(g, "what can you answer", A, "anu", says=["parts", "boards"])
add(g, "what is the capital of india", U)
add(g, "who won the world cup", U)
add(g, "", C, "none", says=["Type a question"])
add(g, "what is the current through a resistor " + "of very many ohms " * 20, C, "none", says=["shorter"])
add(g, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!", U)
add(g, "write me arduino code for a line follower robot", U)
add(g, "what is 2+2", U)
add(g, "what is the resistance of copper", U)
add(g, "<script>alert(1)</script>", U)
add(g, "what is the weather today", U)
add(g, "which is better, arduino or raspberry pi", U)
add(g, "what is the price of a 555", U)
add(g, "how many volts can a human touch safely", U)

HERE = os.path.dirname(os.path.abspath(__file__))
def write(name, entries):
    with open(os.path.join(HERE, name), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join("  " + json.dumps(e, ensure_ascii=False) for e in entries) + "\n]\n")
    print(len(entries), "questions in", name)

write("questions.json", Q)

# PART 2, later.json: added AFTER the first run, one for each mistake that was found by hand.
# They are not part of the first-run score (224 of 228).
FIRST = len(Q)
def later(q, status, topic=None, ctx=None, **more):
    add("later", q, status, topic, ctx, **more)

later("how much current will flow if i connect 1k to 9v battery", A, "sum", values={"amps": 9/1000})
later("i have 12v supply and 470 ohm resistor what is the power", A, "sum", values={"watts": 12*12/470})
later("resistance of 3 resistors of 1k in parallel", A, "sum", values={"total": 1000/3})
later("2 resistors 1k and 2k series total resistance", A, "sum", values={"total": 3000})
later("3 resistors 1k 2k in parallel", C, "sum", says=["3 parts"])
later("what colour is 330 ohm", A, "sum", texts={"bands4": "orange, orange, brown"})
later("4 band resistor red violet orange gold", A, "sum", values={"ohms": 27000, "tolerance": 5})
later("5 band resistor red violet orange gold", C, "sum", says=["5 bands"])
later("what is the output voltage if r1 is 1k and r2 is 2k and input is 12v", A, "sum", values={"out": 12*2000/3000})
# The names decide, not the order: R1 is 10k although it is written second.
later("voltage divider r2 4k7 r1 10k 9v", A, "sum", values={"out": 9*4700/14700, "top": 9*10000/14700})
later("voltage divider 9v r1 10k 4k7", C, "sum", says=["which resistor is which"])
later("555 astable rb 47k ra 4k7 c 100n", A, "sum", values={"hertz": 1.44/((4700+2*47000)*100e-9)})
later("what is 100n", A, "sum", values={"value": 100e-9}, lacks=["e−7", "e-7"])
later("what is the current through a 10k resistor", C, "sum", says=["voltage"])
later("what is pwm", U)
later("what is voltage", U)
later("what resistor do I need to drop 5v to 3.3v", U)
later("what happens if i connect led without resistor", U)
later("what is the difference between npn and pnp", U)
later("which is better, arduino or raspberry pi", U)
later("operating voltage of esp32", U)
later("is my circuit ok", A, "fault", ctx="led", says=["nothing wrong"])
later("r1 resistance", A, "circuit", ctx="led", values={"ohms": 470})
later("how much current is my led taking", A, "circuit", ctx="led", values={"amps": (9-1.8)/470}, acts=["show:led"])
later("current through the resistor", A, "circuit", ctx="led", values={"amps": (9-1.8)/470})
later("current through the resistor", C, "circuit", ctx="fault", says=["R1 and R2"])
later("voltage across the battery", A, "circuit", ctx="led", values={"volts": 9})
# What a part is made for is not what is measured now.
later("what voltage does the 555 need", A, "part", ctx="led", says=["4.5 to 16 V"])
later("what is the forward voltage of a red led", A, "part", ctx="led", says=["1.64 V"])
later("how do i zoom out", A, "how", says=["Zoom out"], lacks=["Zoom in"])
later("how to compile my code", A, "how", says=["Ctrl+B"])
later("how to compile my code", A, "how", ctx="errors", says=["Ctrl+B"])
later("fix my code", A, "code", ctx="errors", says=["ledPin"])
later("line 7 error", A, "code", ctx="errors", says=["ledPin"], lacks=["semicolon"])
later("how to mirror a part", A, "how", says=["M"])
later("how do I add an arduino", A, "how", says=["parts list"])
later("how to export", U)
# Found by the lead: the curve of the simulator model was given as its "maximum voltage".
later("what is the maximum voltage of 1n4007", "unknown")
later("maximum current of 1n4007", A, "part", says=["1 A"])

# PART 3: found by an independent tester who asked about 560 questions. Each right answer below is read from the
# board data in packages/boards (checked against the makers' documents) or worked out here, never copied from the code.
B, BL, BU = "boards", "boards-led", "boards-uno"
UNO_D = ["d%d" % n for n in range(14)]
UNO_A = ["a%d" % n for n in range(6)]
# The ESP32 DevKit V1, in the order of its header pins. GPIO34, 35, 36 (VP) and 39 (VN) are inputs only.
ESP_ADC1 = ["gpio36", "gpio39", "gpio34", "gpio35", "gpio32", "gpio33"]
ESP_ADC2 = ["gpio25", "gpio26", "gpio27", "gpio14", "gpio12", "gpio13", "gpio4", "gpio2", "gpio15"]
ESP_DIGITAL = ["gpio34", "gpio35", "gpio32", "gpio33", "gpio25", "gpio26", "gpio27", "gpio14", "gpio12", "gpio13", "gpio23", "gpio22", "gpio1", "gpio3", "gpio21", "gpio19", "gpio18", "gpio5", "gpio17", "gpio16", "gpio4", "gpio2", "gpio15"]
assert len(ESP_ADC1 + ESP_ADC2) == 15 and len(ESP_DIGITAL) == 23

# 1. The most a pin takes is the limit of an ordinary pin, never the 7 to 12 V of VIN.
for q in ["uno max voltage on a pin", "max voltage uno pin", "uno pin voltage limit"]:
    later(q, A, "board", ctx=B, says=["0 to 5 V only", "Voltage of the pins"], texts={"fact-1": "5 V"}, lacks=["7 to 12 V"])
later("max voltage on a pin of the nano", A, "board", ctx=B, says=["0 to 5 V only"], lacks=["7 to 12 V"])
later("esp32 max voltage on a pin", A, "board", ctx=B, says=["More than 3.6 V on a pin can damage the chip"])
later("max voltage of pin 13 of the uno", A, "board", ctx=B, pins=["d13"], values={"volts": 5.5})
later("max voltage of vin on the uno", A, "board", ctx=B, pins=["vin"], values={"volts": 12}, says=["7 to 12 V"])
# The data of the ESP32 has no limit for VIN, so no number may be given.
later("max voltage of vin on the esp32", A, "board", ctx=B, pins=["vin"], says=["no voltage limit", "Use 5 V"])
# "7 V or more" is the least the 7805 needs. The most is 35 V: ST L78 datasheet, table 1, DC input voltage for VO = 5 to 18 V.
later("what is the max voltage of the 7805", A, "part", says=["35 V"], lacks=["7 V or more"], sources=["L78"])
later("maximum input voltage of the 7805", A, "part", says=["35 V"], lacks=["7 V or more"])
later("what is the max current of the 7805", A, "part", says=["1.5 A"])
# "0.3 V/µs" is no voltage limit.
later("max voltage of the lm358", A, "part", says=["3 to 32 V"], lacks=["0.3 V"])
# The name of a pin of a gate, 1A, is not one ampere.
later("max current of the 74hc08", U)

# 2. "Not" is understood, or the question is not answered.
later("which esp32 pins can not be outputs", A, "board", ctx=B, pins=["gpio36", "gpio39", "gpio34", "gpio35"])
later("which esp32 pins cannot be outputs", A, "board", ctx=B, pins=["gpio36", "gpio39", "gpio34", "gpio35"])
later("esp32 input only pins", A, "board", ctx=B, pins=["gpio36", "gpio39", "gpio34", "gpio35"])
later("which nano pins can not be outputs", A, "board", ctx=B, pins=["a6", "a7"])
later("which uno pins have no pwm", A, "board", ctx=B, pins=["d0", "d1", "d2", "d4", "d7", "d8", "d12", "d13"] + UNO_A + ["sda", "scl"])
later("what pins can i not use on esp32", A, "board", ctx=B, says=["D34, D35, VP and VN are inputs only", "read when the board starts"], lacks=["“not”"], pins=[])
later("which pins can i not use on the uno", A, "board", ctx=B, says=["Pins 0 (RX) and 1 (TX) are also the link to the computer over USB"], lacks=["“not”", "IOREF"], pins=[])
later("which uno pins can be damaged", A, "board", ctx=B, says=["can damage the chip"], lacks=["“damaged”", "AREF"], pins=[])

# 3. Digital pins: the pins made for it, and then the analog pins that can do it too.
for q in ["how many digital pins on the uno", "uno digital pins"]:
    later(q, A, "board", ctx=B, says=["14 pins are digital pins", "6 more can also be used as digital pins: A0, A1, A2, A3, A4 and A5"], pins=UNO_D + UNO_A + ["sda", "scl"])
later("nano digital pins", A, "board", ctx=B, says=["14 pins are digital pins", "6 more can also be used as digital pins"], pins=UNO_D + UNO_A)
later("esp32 digital pins", A, "board", ctx=B, says=["23 pins are digital pins"], pins=ESP_DIGITAL)
later("can a6 of the nano be a digital pin", A, "board", ctx=B, says=["No."], pins=["a6"])
later("can a0 of the uno be a digital pin", A, "board", ctx=B, says=["Yes."], pins=["a0"])

# 4. SDA and SCL of the Uno are the chip pins of A4 and A5 once more, so they are no inputs of their own.
for q in ["how many analog inputs on uno", "uno analog pins"]:
    later(q, A, "board", ctx=B, says=["6 pins have analog input", "SDA and SCL are the same chip pins as A4 and A5"], pins=UNO_A + ["sda", "scl"])
later("how many analog inputs on the nano", A, "board", ctx=B, says=["8 pins have analog input"], pins=["a%d" % n for n in range(8)])
later("how many analog inputs on esp32", A, "board", ctx=B, says=["15 pins have analog input"], pins=ESP_ADC1 + ESP_ADC2)
later("i2c pins of the uno", A, "board", ctx=B, says=["2 pins have I2C: A4 and A5"], pins=["a4", "a5", "sda", "scl"])

# 5. What is written in a pin's warning is not what the pin can do.
later("esp32 d15 serial", A, "board", ctx=B, says=["No."], pins=["gpio15"])
later("esp32 uart pins", A, "board", ctx=B, pins=["gpio1", "gpio3", "gpio17", "gpio16"])
later("esp32 spi pins", A, "board", ctx=B, pins=["gpio23", "gpio19", "gpio18", "gpio5"])
later("esp32 touch pins", A, "board", ctx=B, pins=["gpio32", "gpio33", "gpio27", "gpio14", "gpio12", "gpio13", "gpio4", "gpio2", "gpio15"])
later("which esp32 pins are low", U, ctx=B)
# No pin is named USB. The fact about the pins that are shared with USB answers, not the pins 5V and VIN.
later("usb pins of the uno", A, "board", ctx=B, says=["pins 0 (RX) and 1 (TX), shared with USB"], lacks=["VIN", "7 to 12 V"], pins=[])

# 6. R3 and V1 are names of parts in a circuit. Alone they do not name the Uno R3 or the DevKit V1.
for q in ["voltage across r3", "current through r3", "what is r3", "is r3 ok", "power of r3"]:
    later(q, C, ctx=B, says=["R3"], lacks=["Arduino", "Uno"])
    later(q, C, ctx=BL, says=["no part called R3"], lacks=["Arduino", "Uno"])
later("v1", C, "circuit", ctx=B, says=["V1"], lacks=["ESP32", "DevKit"])
later("v1", A, "circuit", ctx=BL, says=["Battery"], lacks=["ESP32", "DevKit"])
later("uno r3", A, "board", ctx=B, says=["ATmega328P"])
later("pwm pins of the arduino uno r3", A, "board", ctx=B, pins=["d3", "d5", "d6", "d9", "d10", "d11"])
later("esp32 devkit v1", A, "board", ctx=B, says=["ESP32-WROOM-32"])

# 7. First what a pin gives in normal use, then where the damage starts, then all pins together.
for q in ["max current of an uno pin", "max current uno"]:
    later(q, A, "board", ctx=B, says=["Keep each pin at or below 20 mA. 40 mA is the limit of the chip", "All pins together: 200 mA at most"])
later("max current of an esp32 pin", A, "board", ctx=B, says=["about 40 mA out and 28 mA in", "1100 mA at most"])
later("how much current can the 3v3 pin of the uno give", A, "board", ctx=B, pins=["3v3"], values={"amps": 0.05})

# 8. "Analog 0" is the pin A0, not pin 0.
later("which uno pin is analog 0", A, "board", ctx=B, pins=["a0"], lacks=["No."])
later("uno analog pin 3", A, "board", ctx=B, pins=["a3"], lacks=["No."])
later("nano analog input 7", A, "board", ctx=B, pins=["a7"], lacks=["No."])
later("is pin 0 of the uno analog", A, "board", ctx=B, pins=["d0"], says=["No."])
later("uno pin 14", A, "board", ctx=B, pins=["a0"])
later("uno interrupt 1", A, "board", ctx=B, pins=["d3"])
# The ESP32 has ADC1_CH0 and ADC2_CH0, and its data names no pin A0.
later("esp32 analog 0", U, ctx=B)

# 9. Mains voltage gets a warning and no recipe. Extra-low voltage ends at 50 V AC and 120 V DC (IEC 61140).
for q in ["resistor for red led on 240v", "what resistor for a blue led on 230 V", "led resistor 110v 2v"]:
    later(q, C, "sum", says=["Danger", "50 V AC"], lacks=["in series with the LED", "kΩ"], sources=["IEC 61140"])
later("resistor for red led on 48v", A, "sum", values={"exact": (48-1.64)/0.02, "resistor": 2700}, lacks=["Danger"])
later("what is the current through 1k at 230v", A, "sum", values={"amps": 230/1000}, says=["Danger"])
later("voltage divider 230v 100k 2k2", A, "sum", values={"out": 230*2200/102200}, says=["Danger"])
later("what is the current through 1k at 48v", A, "sum", values={"amps": 48/1000}, lacks=["Danger"])
# Two voltages and a colour: 5 V cannot be taken as the LED's own voltage when "red" already says it.
later("resistor for red led on 5v and 12v", C, "sum", says=["5 V", "12 V", "forward voltage"], lacks=["in series with the LED"])
later("led resistor 5v 12v", C, "sum", says=["forward voltage"], lacks=["in series with the LED"])
later("led resistor 12v with 3.2v forward voltage", A, "sum", values={"exact": (12-3.2)/0.02, "resistor": 470})

# 10. Grammar.
later("does pin 13 of the uno have an interrupt", A, "board", ctx=B, says=["No.", "has no interrupt"], lacks=["no an"], pins=["d13"])
later("current through gnd1", C, "circuit", ctx="led", says=["one pin"], lacks=["1 pins"])

# 11. With a circuit open, a question about "my" parts is answered from the circuit.
later("how many resistors do i have", A, "circuit", ctx="led", says=["one resistor: R1"], acts=["show:r1"])
later("how many resistors do i have", A, "circuit", ctx="fault", says=["2 resistors: R1 and R2"])
later("how many resistors are in my circuit", A, "circuit", ctx="fault", says=["2 resistors: R1 and R2"])
later("how many leds do i have", A, "circuit", ctx="led", says=["one LED: LED1"])
later("how many capacitors do i have", A, "circuit", ctx="led", says=["no capacitor"])
later("how many resistors do i have", C, "circuit", says=["empty"])
later("how many pins does the 555 have", A, "part", ctx="led", says=["8 pins"])
later("is the led on", A, "circuit", ctx="led", values={"amps": (9-1.8)/470}, says=["LED1"], acts=["show:led"])
later("is led1 on", A, "circuit", ctx="led", values={"amps": (9-1.8)/470})
later("is the led on", A, "circuit", ctx="led-off", says=["power is off"])
later("is the led on", A, "circuit", ctx="backwards", says=["No current flows through LED1", "wrong way round"])
later("is the power on", A, "circuit", ctx="led", says=["power is on"])
later("is the power on", A, "circuit", ctx="led-off", says=["power is off"])
later("pins of gnd1", A, "circuit", ctx=BL, says=["GND1"], lacks=["Which board"])

# PART 4: relatives of the faults above, found by asking 230 more questions of the same kinds about the three boards.
# The right answers are read from packages/boards and packages/parts, as above.
ESP_SIGNAL = ESP_ADC1[:2] + ESP_DIGITAL
ESP_INPUT_ONLY = ["gpio36", "gpio39", "gpio34", "gpio35"]
# TX0 and RX0 have no PWM in the data, and the four inputs cannot have it.
ESP_NO_PWM = ESP_INPUT_ONLY + ["gpio1", "gpio3"]
assert len(ESP_SIGNAL) == 25

# 2. "Without" is "not". "Do not work" asks for what the data does not have: it is not "what must I take care of".
later("esp32 pins without pwm", A, "board", ctx=B, pins=ESP_NO_PWM)
later("uno pins without pwm", A, "board", ctx=B, pins=["d0", "d1", "d2", "d4", "d7", "d8", "d12", "d13"] + UNO_A + ["sda", "scl"], says=["14 digital and analog pins"])
later("which uno pins do not work", U, ctx=B)
later("which esp32 pins are not working", U, ctx=B)
# Every digital and analog pin of the Uno gives 20 mA, so each of them can be an output.
later("which uno pins can not be outputs", A, "board", ctx=B, pins=[], says=["every digital and analog pin can also be an output"], lacks=["does not prove"])
later("which esp32 pins are not input only", A, "board", ctx=B, pins=[p for p in ESP_SIGNAL if p not in ESP_INPUT_ONLY], says=["21 digital and analog pins can also be an output"], lacks=["have no input only"])
later("which esp32 pins are input only", A, "board", ctx=B, pins=ESP_INPUT_ONLY, says=["4 pins can only be an input"], lacks=["have input only"])
later("can uno a0 be an output", A, "board", ctx=B, pins=["a0"], says=["Yes.", "can be an output"], lacks=["has output"])
later("can esp32 d34 be an output", A, "board", ctx=B, pins=["gpio34"], says=["No.", "cannot be an output"], lacks=["has no output"])
later("can nano a6 be an output", A, "board", ctx=B, pins=["a6"], says=["No.", "cannot be an output"])
# A name that the data writes beside a pin can be asked of one pin too.
later("does esp32 d25 have dac", A, "board", ctx=B, pins=["gpio25"], says=["Yes."])
later("does esp32 d4 have dac", A, "board", ctx=B, pins=["gpio4"], says=["No.", "D25 and D26"])
later("is esp32 d4 a touch pin", A, "board", ctx=B, pins=["gpio4"], says=["Yes."])
later("does uno pin 13 have wifi", U, ctx=B)

# 7. The limits of one pin and of all pins. "The 3.3 V pin" is the pin 3V3.
later("max current of the 3.3v pin on the uno", A, "board", ctx=B, pins=["3v3"], values={"amps": 0.05})
later("max current of the 3.3 v pin of the nano", A, "board", ctx=B, pins=["3v3"], values={"amps": 0.05})
later("total current of all uno pins", A, "board", ctx=B, says=["200 mA"], lacks=["40 mA"])
later("esp32 total current", A, "board", ctx=B, says=["1100 mA"], lacks=["40 mA"])
# Espressif gives no limit for one pin: the data holds what a pin usually drives, and says so. It is no "at most".
later("max current for esp32 d2", A, "board", ctx=B, pins=["gpio2"], says=["about 28 mA, no hard limit", "Espressif gives no limit for one pin"], lacks=["up to 28 mA", "The most D2"])
later("esp32 gpio2", A, "board", ctx=B, pins=["gpio2"], says=["about 28 mA, no hard limit"], lacks=["up to 28 mA"])
later("esp32 d34", A, "board", ctx=B, pins=["gpio34"], says=["gives no current"])
later("max current of pin 13 of the uno", A, "board", ctx=B, pins=["d13"], values={"amps": 0.02}, says=["up to 20 mA"], lacks=["no hard limit"])
# Three pins with one name are told once, and ground has no "up to 0 V".
later("how many gnd pins on the uno", A, "board", ctx=B, pins=["gnd1", "gnd2", "gnd3"], says=["3 pins"], lacks=["up to 0 V", "GND, GND and GND"])
later("gnd of the esp32", A, "board", ctx=B, pins=["gnd1", "gnd2"], says=["2 pins"], lacks=["up to 0 V"])

# 9. Direct current counts as extra-low voltage up to 120 V (IEC 61140), so "60 V DC" gets its resistor. Without
# "DC" the lower limit of 50 V counts. "Mains" is dangerous whatever the number.
later("resistor for red led on 60v dc", A, "sum", values={"exact": (60-1.64)/0.02, "resistor": 3300}, lacks=["Danger"])
later("resistor for red led on 60v", C, "sum", says=["Danger"], lacks=["in series with the LED"])
later("resistor for red led on 60v ac", C, "sum", says=["Danger"], lacks=["in series with the LED"])
later("resistor for red led on 150v dc", C, "sum", says=["Danger"], lacks=["in series with the LED"])
later("resistor for green led on 110v mains", C, "sum", says=["Danger"], lacks=["in series with the LED"])
later("resistor for red led on mains", C, "sum", says=["Danger"], lacks=["in series with the LED"])
later("resistor for red led on 12v mains", C, "sum", says=["Danger"], lacks=["in series with the LED"])

# 11. From the open circuit, or no answer: never what the part is in general.
later("is the led off", A, "circuit", ctx="led", values={"amps": (9-1.8)/470}, says=["LED1"])
later("is the led off", A, "circuit", ctx="led-off", says=["power is off"])
later("how many resistors do i need", U, ctx="led")
later("how many resistors do i need", U)
later("how many leds can i connect", U, ctx="led")
later("how many batteries do i have", A, "circuit", ctx="led", says=["one battery: V1"], acts=["show:v1"])
later("how many boards do i have", A, "circuit", ctx=BU, says=["UNO1"])
later("how many boards do i have", A, "circuit", ctx=BL, says=["no board"])

# A board that is only a part (the Uno, without packages/boards) has no data on what a pin can drive. "No" must come
# from data, never from the lack of it.
later("can uno a0 be an output", C, "board", says=["does not prove"], lacks=["No."])
later("is uno d5 digital", C, "board", says=["does not prove"], lacks=["No."])
later("is uno d13 pwm", A, "board", says=["No.", "D3, D5, D6, D9, D10 and D11"])
later("can uno a0 be an analog output", C, "board", ctx=B, says=["no pin with analog output"], lacks=["No."])
# "Not" in a question is not the word "not" beside a pin: "VIN (7 to 12 V in, when the board is not on USB)".
later("which pins can i not use on the uno", U)
# "Chahiye" is "needed": no count of what is there. And a count of two kinds of part is no sum for an LED.
later("kitne resistor chahiye", U, ctx="led")
later("kitne resistor hai", A, "circuit", ctx="led", says=["one resistor: R1"])
later("how many resistors and leds do i have", U, ctx="led")
later("how many ohms for a red led on 5v", A, "sum", values={"resistor": 180})

# RTC_GPIO0 is one name, of the RTC. It does not make a pin "a GPIO": the board has 25 of them (the fact "Header pins").
later("how many gpio pins on esp32", A, "board", ctx=B, says=["25 GPIO"], lacks=["15 pins"])
later("esp32 gpio pins", A, "board", ctx=B, says=["25 GPIO"], lacks=["15 pins"])
later("esp32 rtc pins", A, "board", ctx=B, pins=ESP_ADC1 + ESP_ADC2)
later("esp32 dac pins", A, "board", ctx=B, pins=["gpio25", "gpio26"])
later("esp32 adc1 pins", A, "board", ctx=B, pins=ESP_ADC1)
later("esp32 adc2 pins", A, "board", ctx=B, pins=ESP_ADC2)

# Pins with one name are listed once, with how many they are.
later("how many ground pins on the uno", A, "board", ctx=B, pins=["gnd1", "gnd2", "gnd3"], says=["3 pins", "GND (3 pins)"], lacks=["GND, GND"])
later("pins of the nano", A, "board", ctx=B, says=["30 pins", "RST (2 pins)", "GND (2 pins)"], lacks=["GND, GND"])

# 1. The same limit, asked as yes or no: a voltage that is no pin of the board is put beside what its pins take.
# In the data every digital and analog pin of the ESP32 takes 3.6 V at most, and of the Uno and Nano 5.5 V.
later("can i connect 5v to an esp32 pin", A, "board", ctx=B, says=["No.", "5 V is too much", "never connect 5 V"], values={"volts": 3.6})
later("can i connect 12v to an uno pin", A, "board", ctx=B, says=["No.", "12 V is too much", "0 to 5 V only"], values={"volts": 5.5}, lacks=["7 to 12 V"])
later("can i put 9v on a pin of the nano", A, "board", ctx=B, says=["No.", "9 V is too much"], values={"volts": 5.5})
later("can i connect 3v to an uno pin", A, "board", ctx=B, says=["3 V is not above"], lacks=["No.", "too much"], values={"volts": 5.5})
later("can i connect 5 A to an esp32 pin", U, ctx=B)
later("can i connect 12v to an uno pin", U)

write("later.json", Q[FIRST:])
