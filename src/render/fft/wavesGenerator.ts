// @ts-nocheck
// From Popov72/OceanDemo (MIT), a Babylon.js port of gasgiant/FFT-Ocean (MIT, Ivan Pensionerov). See LICENSE.md.
import * as BABYLON from '../../babylon';
import { FFT } from "./fft";
import { WavesCascade } from "./wavesCascade";
import { OnePass } from "./onepass";
import { WavesSettings } from "./wavesSettings";

export class WavesGenerator {
    public lengthScale: number[];

    private _engine: BABYLON.Engine;
    private _startTime: number;
    private _rttDebug: any;
    private _fft: FFT;
    private _one: OnePass | null;
    private _noise: BABYLON.Texture;
    private _cascades: WavesCascade[];
    private _displacementMap: BABYLON.Nullable<Uint16Array>;
    private _wavesSettings: WavesSettings;

    public getCascade(num: number) {
        return this._cascades[num];
    }

    public get waterHeightMap() {
        return this._displacementMap;
    }

    public get waterHeightMapScale() {
        return this.lengthScale[0];
    }

    constructor(size: number, wavesSettings: WavesSettings, scene: BABYLON.Scene, rttDebug: any, noise: BABYLON.Nullable<ArrayBuffer>, steps = false) {   // steps: the old way, one butterfly step at a time (to compare)
        this._engine = scene.getEngine();
        this._rttDebug = rttDebug;
        this._startTime = new Date().getTime() / 1000;
        this._displacementMap = null;
        this._wavesSettings = wavesSettings;

        this._fft = new FFT(scene.getEngine(), scene, this._rttDebug, 1, size);
        this._noise = this._generateNoiseTexture(size, noise);

        this._rttDebug.setTexture(0, "noise", this._noise);

        this.lengthScale = [250, 17, 5];

        this._cascades = [
            new WavesCascade(size, this._noise, this._fft, this._rttDebug, 2, this._engine),
            new WavesCascade(size, this._noise, this._fft, this._rttDebug, 12, this._engine),
            new WavesCascade(size, this._noise, this._fft, this._rttDebug, 22, this._engine),
        ];

        this._one = !steps && OnePass.fits(this._engine, size) ? new OnePass(this._engine, size, this._fft, this._cascades) : null;
        this.initializeCascades();
    }

    public initializeCascades(): void {
        let boundary1 = 0.0001;
        for (let i = 0; i < this.lengthScale.length; ++i) {
            const boundary2 = i < this.lengthScale.length - 1 ?  2 * Math.PI / this.lengthScale[i + 1] * 6 : 9999;
            this._cascades[i].calculateInitials(this._wavesSettings, this.lengthScale[i], boundary1, boundary2);
            boundary1 = boundary2;
        }
    }

    public update(time: number = (new Date().getTime() / 1000) - this._startTime): void {
        if (!this._one?.run(time)) for (let i = 0; i < this._cascades.length; ++i) {
            this._cascades[i].calculateWavesAtTime(time);
        }
        this._getDisplacementMap();
    }

    public dispose(): void {
        for (let i = 0; i < this._cascades.length; ++i) {
            this._cascades[i].dispose();
        }
        this._one?.dispose(); this._readBuf?.b.destroy(); this._readBuf = null; this._failed = 9;
        this._noise.dispose();
        this._fft.dispose();
    }

    private _reading = false;
    private _readBuf: any = null;
    private _failed = 0;
    // The largest cascade read back to the CPU (half floats), for buoyancy and shot splashes; one read in flight at a time.
    // Done here and not with Babylon's readPixels, which leaves an error in the reading uncaught (an iPhone whose graphics
    // process had been stopped) and makes a buffer for every read.
    private _getDisplacementMap(): void {
        if (this._reading || this._failed > 3) return; this._reading = true;
        this._readBack().then(() => { this._failed = 0; }, () => { this._failed++; this._readBuf = null; }).then(() => { this._reading = false; });
    }

    private async _readBack(): Promise<void> {
        const engine = this._engine as any, device = engine._device, tex = this._cascades[0].displacement.getInternalTexture() as any, texture = tex?._hardwareTexture?.underlyingResource;
        if (!texture) return;
        const N = tex.width, row = Math.ceil(N * 8 / 256) * 256, size = row * N;
        if (this._readBuf?.device !== device) this._readBuf = { device, b: device.createBuffer({ label: 'sea heights', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) };
        const b = this._readBuf.b, enc = device.createCommandEncoder({});
        enc.copyTextureToBuffer({ texture }, { buffer: b, bytesPerRow: row }, [N, N, 1]); device.queue.submit([enc.finish()]);
        await b.mapAsync(GPUMapMode.READ);
        const src = new Uint16Array(b.getMappedRange()), wide = N * 4, step = row / 2;
        let out: Uint16Array;
        if (step === wide) out = src.slice(); else { out = new Uint16Array(wide * N); for (let y = 0; y < N; y++) out.set(src.subarray(y * step, y * step + wide), y * wide); }
        b.unmap(); this._displacementMap = out; (this as any).reads = ((this as any).reads || 0) + 1;
    }

    private _normalRandom(): number {
        return Math.cos(2 * Math.PI * Math.random()) * Math.sqrt(-2 * Math.log(Math.random()));
    }

    private _generateNoiseTexture(size: number, noiseBuffer: BABYLON.Nullable<ArrayBuffer>): BABYLON.Texture {
        const numChannels = noiseBuffer ? 4 : 2;
        const data = new Float32Array(size * size * numChannels);

        if (noiseBuffer) {
            const buf = new Uint8Array(noiseBuffer);
            const tmpUint8 = new Uint8Array(4);
            const tmpFloat = new Float32Array(tmpUint8.buffer, 0, 1);

            let offset = 0x094b;
            let dataOffset = 0;
            for (let j = 0; j < 256; ++j) {
                offset += 8;
                offset += 256 * 4; // A channel
                offset += 256 * 4; // B channel
                for (let i = 0; i < 256; ++i) { // G channel
                    tmpUint8[0] = buf[offset++];
                    tmpUint8[1] = buf[offset++];
                    tmpUint8[2] = buf[offset++];
                    tmpUint8[3] = buf[offset++];
                    data[dataOffset + 1 + i * 4] = tmpFloat[0];
                }
                for (let i = 0; i < 256; ++i) { // R channel
                    tmpUint8[0] = buf[offset++];
                    tmpUint8[1] = buf[offset++];
                    tmpUint8[2] = buf[offset++];
                    tmpUint8[3] = buf[offset++];
                    data[dataOffset + 0 + i * 4] = tmpFloat[0];
                }
                for (let i = 0; i < 256; ++i) { // A channel
                    data[dataOffset + 3 + i * 4] = 1;
                }
                dataOffset += 256 * 4;
            }
        } else {
            for (let i = 0; i < size; ++i) {
                for (let j = 0; j < size; ++j) {
                    data[j * size * 2 + i * 2 + 0] = this._normalRandom();
                    data[j * size * 2 + i * 2 + 1] = this._normalRandom();
                }
            }
        }

        const noise = new BABYLON.RawTexture(data, size, size, numChannels === 2 ? BABYLON.Constants.TEXTUREFORMAT_RG : BABYLON.Constants.TEXTUREFORMAT_RGBA, this._engine, false, false, BABYLON.Constants.TEXTURE_NEAREST_SAMPLINGMODE, BABYLON.Constants.TEXTURETYPE_FLOAT);
        noise.name = "noise";

        return noise;
    }
}