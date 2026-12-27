// MicroPython as micropython.org gives it out: the files this version of Anu knows. Each was downloaded from there on
// 2026-12-27 and its checksum taken. Where a file goes in the chip is written on the page of its board
// (https://micropython.org/download/<id>/, "Installation instructions"), and for the ESP8266 in its tutorial
// (https://docs.micropython.org/en/latest/esp8266/tutorial/intro.html).
import type { KnownFile } from '@anu/build';
import type { Firmware } from '@anu/contract';

export interface KnownFirmware extends Firmware {
  readonly file: KnownFile;
  /** For a board that is written over its port: the chip as esptool-js names it, and the address of the file in it. */
  readonly chip?: string;
  readonly address?: number;
}

const VERSION = '1.29.0';

function known(id: string, name: string, end: 'bin' | 'uf2', bytes: number, sha256: string, boards: readonly string[], chip?: string, address?: number): KnownFirmware {
  const url = `https://micropython.org/resources/firmware/${id}-20260824-v${VERSION}.${end}`;
  const file = { url, sha256, bytes, name: `MicroPython ${VERSION}` };
  return { id, name, version: VERSION, download: bytes, by: end === 'uf2' ? 'drive' : 'port', boards, file, ...(chip === undefined ? {} : { chip }), ...(address === undefined ? {} : { address }) };
}

export const FIRMWARE: readonly KnownFirmware[] = [
  known('RPI_PICO', 'Raspberry Pi Pico', 'uf2', 680_960, 'e1160e602e277d85920adb5fe741435edccba9ba6ecadc85fdab75252eeff4e9', ['arduino:mbed_rp2040:pico', 'rp2040:rp2040:rpipico']),
  known('RPI_PICO_W', 'Raspberry Pi Pico W', 'uf2', 1_811_456, 'f918c0a082c6daf53e27998b7f990ba5f065db2e298b21a34024532a20786794', ['rp2040:rp2040:rpipicow']),
  known('ESP32_GENERIC', 'ESP32', 'bin', 1_790_544, 'e67ad6015a0a504c1fec9aa9bbf589d0432ed28e62546f4f8dd8a147f8bd95f6', ['esp32:esp32:esp32'], 'ESP32', 0x1000),
  known('ESP32_GENERIC_S3', 'ESP32-S3', 'bin', 1_783_296, '1dd9dcd27ba2d6a1cb7f7b49a063f46d3d807d68b0151161233920228285e300', ['esp32:esp32:esp32s3'], 'ESP32-S3', 0),
  known('ESP32_GENERIC_C3', 'ESP32-C3', 'bin', 1_754_736, 'bf72ed9eb88ad3a8f49d02c3d371f9ea34c90a8a303aeb9e324d8efd4a2a655a', ['esp32:esp32:esp32c3'], 'ESP32-C3', 0),
  known('ESP8266_GENERIC', 'ESP8266 (NodeMCU, D1 mini)', 'bin', 643_424, '94bfdf94a6c48ac5dfe79203577baad61a58c2525cc39a010b934a6666d4c551', ['esp8266:esp8266:nodemcuv2', 'esp8266:esp8266:d1_mini', 'esp8266:esp8266:generic'], 'ESP8266', 0),
];
