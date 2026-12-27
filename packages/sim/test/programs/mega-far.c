// Code and a table in the upper half of an ATmega2560's 256 KB, as a very large program has them. Built with avr-gcc 7.3:
//   avr-gcc -mmcu=atmega2560 -Os -Wl,--section-start=.far=0x30000,--section-start=.far_table=0x34000 mega-far.c -o mega-far.elf
//   avr-objcopy -O ihex -R .eeprom mega-far.elf mega-far.hex
#include <avr/io.h>
#include <avr/pgmspace.h>

#define FAR __attribute__((section(".far"), noinline, used))

// Of assembly, so that its cycles can be counted from the instruction set manual (22-bit program counter):
// round: CALL 5, back here DEC 1, BRNE 2; middle: INC 1, RCALL 4, RET 5; inner: INC 1, NOP 1, RET 5. That is 25.
FAR __attribute__((naked)) void rounds(void) {
  __asm__(
      "ldi r18, 100\n"
      "round: call middle\n"
      "dec r18\n"
      "brne round\n"
      "ret\n"
      "middle: inc r19\n"
      "rcall inner\n"
      "ret\n"
      "inner: inc r20\n"
      "nop\n"
      "ret\n");
}

// The same with STS to a register of a port: STS 2, DEC 1, BRNE 2, 100 times but for the last BRNE; LDI 1, RET 5.
FAR __attribute__((naked)) void stores(void) {
  __asm__(
      "ldi r18, 100\n"
      "again: sts 0x3e, r18\n"
      "dec r18\n"
      "brne again\n"
      "ret\n");
}

FAR uint16_t mix(uint16_t sum, uint16_t i) { return sum * 31 + i; }
FAR uint16_t many(uint16_t times) {
  uint16_t sum = 1;
  for (uint16_t i = 0; i < times; i++) sum = mix(sum, i);
  return sum;
}
const char table[] __attribute__((section(".far_table"), used)) = "table upper half\n";
uint16_t (*volatile pointer)(uint16_t, uint16_t) = mix;

static void put(char c) {
  while (!(UCSR0A & _BV(UDRE0)));
  UDR0 = c;
}
static void print(const char *text) {
  while (*text) put(*text++);
}
static void number(const char *name, uint16_t n) {
  char digits[6];
  uint8_t at = 5;
  digits[at] = 0;
  do digits[--at] = '0' + n % 10;
  while (n /= 10);
  print(name);
  print(digits + at);
  put('\n');
}

int main(void) {
  UBRR0L = 8;  // 115200 baud
  UCSR0B = _BV(TXEN0);
  // Counts cycles: the 100 rounds without the BRNE that is not taken (2499), LDI 1 and RET 5; and around that LDS twice
  // to read the timer (4), STD twice to keep that (4) and CALL 5. That is 2518.
  TCCR1B = _BV(CS10);
  uint16_t before = TCNT1;
  rounds();
  uint16_t after = TCNT1;
  number("cycles ", after - before);
  before = TCNT1;
  stores();
  after = TCNT1;
  number("stores ", after - before);
  uint16_t sum = many(300);
  number("sum ", sum);
  number("pointer ", pointer(sum, 7));
  uint_farptr_t at = pgm_get_far_address(table);
  for (char c; (c = pgm_read_byte_far(at)); at++) put(c);
  for (;;);
}
