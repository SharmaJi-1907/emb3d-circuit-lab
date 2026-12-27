// The boards and packs Anu knows by itself, before any list was downloaded, and the lists of packs that do not come from
// Arduino. Everything here is data: a new board is a line.
//
// Read on 2026-12-27. Sizes are the sum of a pack and of the tools it needs, from Arduino's package_index.json and from
// the two lists below. Board names and IDs are from the `boards.txt` of exactly these versions.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { BoardId } from '@anu/contract';

export interface KnownPack {
  readonly id: string;
  readonly name: string;
  readonly newest: string;
  /** Bytes to download, by the computer it is for. */
  readonly sizes: Readonly<Record<string, number>>;
  readonly boards: readonly { readonly id: BoardId; readonly name: string }[];
  /** Whose pack it is, when it is not Arduino's. */
  readonly maker?: string;
  /** What the user has to know first. `on`: only on this system. */
  readonly note?: { readonly text: string; readonly on?: NodeJS.Platform };
  /**
   * The maker's own list, for a pack that Arduino's list does not have. Only the lists here are ever used. They are
   * not signed as Arduino's is, so they are fetched over https only, and only when the user wants the pack. The list
   * gives a checksum for each file, and arduino-cli checks it.
   */
  readonly list?: string;
}

export const KNOWN: readonly KnownPack[] = [
  {
    id: 'arduino:avr',
    name: 'Arduino AVR Boards',
    newest: '1.8.8',
    sizes: { 'linux-x64': 48_985_948, 'linux-arm64': 49_246_061, 'win32-x64': 64_340_869 },
    boards: [
      { id: 'arduino:avr:uno', name: 'Arduino UNO' },
      { id: 'arduino:avr:nano', name: 'Arduino Nano' },
      { id: 'arduino:avr:nano:cpu=atmega328old', name: 'Arduino Nano (old bootloader)' },
      { id: 'arduino:avr:mega', name: 'Arduino Mega or Mega 2560' },
      { id: 'arduino:avr:leonardo', name: 'Arduino Leonardo' },
      { id: 'arduino:avr:micro', name: 'Arduino Micro' },
      { id: 'arduino:avr:pro', name: 'Arduino Pro Mini (5 V, 16 MHz)' },
      { id: 'arduino:avr:pro:cpu=8MHzatmega328', name: 'Arduino Pro Mini (3.3 V, 8 MHz)' },
    ],
  },
  {
    id: 'arduino:mbed_rp2040',
    name: 'Arduino Mbed OS RP2040 Boards',
    newest: '4.6.0',
    sizes: { 'linux-x64': 113_281_328, 'linux-arm64': 116_006_832, 'win32-x64': 143_879_048 },
    boards: [{ id: 'arduino:mbed_rp2040:pico', name: 'Raspberry Pi Pico' }],
  },
  {
    id: 'esp32:esp32',
    name: 'ESP32 boards',
    newest: '3.3.12',
    maker: 'Espressif',
    note: { text: 'A very large download, and it takes even more room once it is unpacked. MicroPython on an ESP32 does not need it.' },
    sizes: { 'linux-x64': 1_812_989_748, 'linux-arm64': 1_792_462_398, 'win32-x64': 1_979_978_247 },
    boards: [
      { id: 'esp32:esp32:esp32', name: 'ESP32 Dev Module' },
      { id: 'esp32:esp32:esp32s3', name: 'ESP32-S3 Dev Module' },
      { id: 'esp32:esp32:esp32c3', name: 'ESP32-C3 Dev Module' },
    ],
  },
  {
    id: 'esp8266:esp8266',
    name: 'ESP8266 boards',
    newest: '3.1.2',
    maker: 'the ESP8266 community',
    note: { text: 'It needs Python 3, which most Linux computers have.', on: 'linux' },
    sizes: { 'linux-x64': 114_400_610, 'linux-arm64': 110_704_818, 'win32-x64': 118_097_290 },
    boards: [
      { id: 'esp8266:esp8266:nodemcuv2', name: 'NodeMCU 1.0 (ESP8266)' },
      { id: 'esp8266:esp8266:d1_mini', name: 'WEMOS D1 mini (ESP8266)' },
    ],
    list: 'https://arduino.esp8266.com/stable/package_esp8266com_index.json',
  },
  {
    id: 'STMicroelectronics:stm32',
    name: 'STM32 boards',
    newest: '3.1.0',
    maker: 'STMicroelectronics',
    note: { text: 'To put a program on the board, STM32CubeProgrammer from ST has to be installed too.' },
    sizes: { 'linux-x64': 369_801_890, 'linux-arm64': 366_321_461, 'win32-x64': 411_909_441 },
    boards: [
      { id: 'STMicroelectronics:stm32:GenF1:pnum=BLUEPILL_F103C8', name: 'Blue Pill (STM32F103C8)' },
      { id: 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F411CE', name: 'Black Pill (STM32F411CE)' },
      { id: 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F401CC', name: 'Black Pill (STM32F401CC)' },
      { id: 'STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_F103RB', name: 'Nucleo F103RB' },
      { id: 'STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_F401RE', name: 'Nucleo F401RE' },
      { id: 'STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_F411RE', name: 'Nucleo F411RE' },
    ],
    // On GitHub, ST's own: github.com/stm32duino/BoardManagerFiles names this address for the board manager.
    list: 'https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json',
  },
];

export const knownPack = (id: string): KnownPack | undefined => KNOWN.find((pack) => pack.id === id);

/** Where arduino-cli keeps a list it has fetched. */
export const listFile = (data: string, url: string): string => join(data, new URL(url).pathname.split('/').at(-1)!);

/** The makers' lists that the user has fetched by installing a pack. A list that is not there must not be named: arduino-cli would complain in every command. */
export const fetchedLists = (data: string): string[] => KNOWN.flatMap((pack) => (pack.list !== undefined && existsSync(listFile(data, pack.list)) ? [pack.list] : []));
