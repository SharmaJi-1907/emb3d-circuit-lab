// What an Arduino Mega has that an Uno has not: more ports, timers, serial ports and analog inputs.
#include <EEPROM.h>
#include <SPI.h>

volatile unsigned changes = 0;
void changed() { changes++; }

// Timer 4's third output with fast PWM and its own interrupt.
volatile unsigned thirds = 0;
ISR(TIMER4_COMPC_vect) { thirds++; }

void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  Serial2.begin(9600);
  Serial3.begin(9600);
  pinMode(13, OUTPUT);
  pinMode(22, OUTPUT);
  pinMode(49, OUTPUT);
  pinMode(A15, INPUT);
  pinMode(30, INPUT_PULLUP);
  pinMode(21, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), changed, RISING);
  attachInterrupt(digitalPinToInterrupt(21), changed, FALLING);

  // PWM on each of the timers: 1/4 on D4, D10, D11, D44 and D5, 3/4 on D3.
  analogWrite(4, 64);
  analogWrite(10, 64);
  analogWrite(11, 64);
  analogWrite(44, 64);
  analogWrite(5, 64);
  analogWrite(3, 191);

  // Fast PWM with ICR4 as its top: 1 kHz, and 1/5 of the time on, on D8 (OC4C).
  pinMode(8, OUTPUT);
  TCCR4A = _BV(COM4C1) | _BV(WGM41);
  TCCR4B = _BV(WGM43) | _BV(WGM42) | _BV(CS41);
  ICR4 = 1999;
  OCR4C = 399;
  TIMSK4 = _BV(OCIE4C);

  EEPROM.write(4095, 77);
  SPI.begin();
  Serial.print("eeprom ");
  Serial.println(EEPROM.read(4095));
  Serial.print("a0 ");
  Serial.println(analogRead(A0));
  Serial.print("a15 ");
  Serial.println(analogRead(A15));
  Serial.print("spi ");
  Serial.println(SPI.transfer(0x5A), HEX);
  Serial.print("d30 ");
  Serial.println(digitalRead(30));
  // Round through three ports: from TX1 to RX2, and the answer from TX3 to RX1.
  Serial1.write('x');
}

void loop() {
  if (Serial2.available()) Serial3.write(Serial2.read() == 'x' ? 'y' : '?');
  if (Serial1.available()) {
    Serial.print("round ");
    Serial.println((char)Serial1.read());
  }
  static unsigned long last = 0;
  if (millis() - last >= 100) {
    last += 100;
    digitalWrite(13, !digitalRead(13));
    digitalWrite(22, !digitalRead(22));
    digitalWrite(49, !digitalRead(49));
    if (last == 500) {
      noInterrupts();
      unsigned now = changes, third = thirds;
      interrupts();
      Serial.print("changes ");
      Serial.println(now);
      Serial.print("thirds ");
      Serial.println(third);
    }
  }
}
