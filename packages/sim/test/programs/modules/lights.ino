// Colour lights on 6, an LED matrix on 11, 10 and 13, and a clock display on 2 and 3, without libraries.
#include <SPI.h>

void colour(byte value) {
  for (byte bit = 0x80; bit; bit >>= 1) {
    PORTD |= _BV(6);
    if (!(value & bit)) PORTD &= ~_BV(6);
    __asm__("nop\nnop\nnop\nnop\nnop\nnop\nnop\nnop\n");
    PORTD &= ~_BV(6);
  }
}

void matrix(byte reg, byte value) {
  digitalWrite(10, LOW);
  SPI.transfer(reg);
  SPI.transfer(value);
  digitalWrite(10, HIGH);
}

const byte CLK = 2, DIO = 3;
void wire(byte pin, bool high) {
  pinMode(pin, high ? INPUT : OUTPUT);
  delayMicroseconds(5);
}
void clockByte(byte value) {
  for (byte i = 0; i < 8; i++) {
    wire(CLK, false);
    wire(DIO, (value >> i) & 1);
    wire(CLK, true);
  }
  wire(CLK, false);
  wire(DIO, true);
  wire(CLK, true);
  wire(CLK, false);
}
void clockSend(const byte *bytes, byte count) {
  wire(DIO, false);
  while (count--) clockByte(*bytes++);
  wire(DIO, false);
  wire(CLK, true);
  wire(DIO, true);
}

void setup() {
  pinMode(6, OUTPUT);
  pinMode(10, OUTPUT);
  SPI.begin();
  delay(1);
  noInterrupts();
  // Green, red, blue: a red one, a dim green one, a blue one.
  static const byte COLOURS[] = {0, 255, 0, 64, 0, 0, 0, 0, 255};
  for (byte value : COLOURS) colour(value);
  interrupts();
  matrix(0x09, 0);
  matrix(0x0b, 7);
  matrix(0x0a, 15);
  matrix(0x0f, 0);
  for (byte row = 0; row < 8; row++) matrix(row + 1, 0x80 >> row);
  matrix(0x0c, 1);
  static const byte WRITE[] = {0x40}, DIGITS[] = {0xc0, 0x06, 0x5b | 0x80, 0x4f, 0x66}, ON[] = {0x8f};
  clockSend(WRITE, 1);
  clockSend(DIGITS, 5);
  clockSend(ON, 1);
}
void loop() {}
