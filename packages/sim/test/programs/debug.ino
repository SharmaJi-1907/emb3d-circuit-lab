// The program of the debugger's tests. debug.hex and debug.json were built from it, for debugging:
//   node packages/sim/test/programs/build-debug.ts
int count = 0;
long big = -70000;
float ratio = 1.5;
bool on = false;
char letter = 'a';
byte levels[3] = {1, 2, 3};
struct Point {
  int x;
  int y;
};
Point where = {3, -4};
String name = "Anu";
volatile unsigned int ticks = 0;

int twice(int value) {
  int result = value * 2;
  return result;
}

int sum(int upTo) {
  int total = 0;
  for (int i = 1; i <= upTo; i++) {
    total += i;
  }
  return total;
}

// Every 2 ms.
ISR(TIMER1_COMPA_vect) {
  ticks++;
}

void setup() {
  pinMode(13, OUTPUT);
  TCCR1A = 0;
  TCCR1B = bit(WGM12) | bit(CS11);
  OCR1A = 3999;
  TIMSK1 = bit(OCIE1A);
}

void loop() {
  count = count + 1;
  int doubled = twice(count);
  digitalWrite(13, HIGH);
  on = true;
  delay(20);
  digitalWrite(13, LOW);
  on = false;
  big = big + sum(3) + doubled;
  where.x = count;
  levels[1] = count;
  ratio = ratio * 2;
  letter = letter + 1;
  while (count == 3) {
  }
}
