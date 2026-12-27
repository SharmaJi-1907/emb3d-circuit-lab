// The sample of the debug tests. debug.elf was built from the files in this folder, for debugging:
//   node packages/build/test/samples/debug/build.ts
#include "helper.h"

enum Mode { OFF, SLOW, FAST = 7 };
typedef unsigned int Count;

const int LED = 13;
int count = -3;
unsigned long big = 4000000000UL;
long long huge = -5;
float ratio = 2.5;
bool on = true;
char letter = 'x';
byte level = 200;
int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
char greeting[6] = "hello";
Mode mode = FAST;
Count turns = 0;
Reading last = {1, 2.5};
int *pointer = &count;
String name = "Anu";
volatile byte ticks = 0;

ISR(TIMER1_COMPA_vect) {
  ticks++;
}

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  static int kept = 0;
  int doubled = twice(count);
  for (byte i = 0; i < 2; i++) {
    int inner = doubled + i;
    kept += inner;
  }
  last = average(last, doubled);
  blink(kept);
  turns++;
  big += huge + level + grid[1][2] + greeting[0] + mode + *pointer + letter;
  ratio = on ? ratio * 2 : 0;
}
