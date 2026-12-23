// @ts-nocheck
// From Popov72/OceanDemo (MIT), a Babylon.js port of gasgiant/FFT-Ocean (MIT, Ivan Pensionerov). See LICENSE.md.
import * as BABYLON from '../../babylon';
import fftInverseFFTCS from "./fftInverseFFT.wgsl?raw";
import fftInverseFFT2CS from "./fftInverseFFT2.wgsl?raw";
import fftInverseFFT3CS from "./fftInverseFFT3.wgsl?raw";
import fftPrecomputeCS from "./fftPrecompute.wgsl?raw";
import { ComputeHelper } from "./computeHelper";


export class FFT {
    private _engine: BABYLON.Engine;
    private _rttDebug: any;
    private _debugFirstIndex: number;
    private _size: number;

    private _precomputedData: BABYLON.BaseTexture;
    private _params: BABYLON.UniformBuffer;
    private _horizontalStepIFFT: BABYLON.ComputeShader[];
    private _verticalStepIFFT: BABYLON.ComputeShader[];
    private _permute: BABYLON.ComputeShader;

    constructor(engine: BABYLON.Engine, scene: BABYLON.Scene, rttDebug: any, debugFirstIndex: number, size: number) {
        this._engine = engine;
        this._rttDebug = rttDebug;
        this._debugFirstIndex = debugFirstIndex;
        this._size = size;
        this._horizontalStepIFFT = [];
        this._verticalStepIFFT = [];
        this._permute = null as any;

        const cs = new BABYLON.ComputeShader("computeTwiddleFactors", this._engine, { computeSource: fftPrecomputeCS }, {
            bindingsMapping: {
                "PrecomputeBuffer": { group: 0, binding: 0 },
                "params": { group: 0, binding: 1 },
            },
            entryPoint: "precomputeTwiddleFactorsAndInputIndices"
        });

        const logSize = Math.log2(size) | 0;

        this._precomputedData = ComputeHelper.CreateStorageTexture("precomputeTwiddle", this._engine, logSize, this._size, BABYLON.Constants.TEXTUREFORMAT_RGBA);

        this._rttDebug.setTexture(this._debugFirstIndex, "precomputeTwiddle", this._precomputedData);

        this._params = new BABYLON.UniformBuffer(this._engine);

        this._params.addUniform("Step", 1);
        this._params.addUniform("Size", 1);

        cs.setStorageTexture("PrecomputeBuffer", this._precomputedData);
        cs.setUniformBuffer("params", this._params);

        this._params.updateInt("Size", this._size);
        this._params.update();

        // the twiddle factors are computed once; retried from IFFT2D until the shader has compiled
        this._twiddle = () => (this._twiddled = this._twiddled || ComputeHelper.Dispatch(cs, logSize, size / 2, 1));
        this._twiddle();

        this._createComputeShaders();
    }

    /** The twiddle factors (onepass.ts), and whether they have been worked out yet. */
    public get twiddles(): BABYLON.BaseTexture { return this._precomputedData; }
    public prepared(): boolean { if (!this._twiddled) this._twiddle(); return !!this._twiddled; }

    public IFFT2D(input: BABYLON.BaseTexture, buffer: BABYLON.BaseTexture): void {
        if (!this._twiddled) this._twiddle();
        const logSize = Math.log2(this._size) | 0;

        // TODO: optimize recreation of binding groups by not ping/ponging the textures
        /*this._horizontalStepIFFT[0].setTexture("InputBuffer", input, false);
        this._horizontalStepIFFT[0].setStorageTexture("OutputBuffer", buffer);
        this._horizontalStepIFFT[1].setTexture("InputBuffer", buffer, false);
        this._horizontalStepIFFT[1].setStorageTexture("OutputBuffer", input);*/

        // One uniform buffer per butterfly step, filled once: rewriting a single buffer between dispatches in the same
        // frame does not work on current WebGPU (every dispatch would see the last value written).
        if (!this._stepParams) {
            this._stepParams = [];
            for (let i = 0; i < logSize; ++i) {
                const ub = new BABYLON.UniformBuffer(this._engine);
                ub.addUniform("Step", 1); ub.addUniform("Size", 1);
                ub.updateInt("Step", i); ub.updateInt("Size", this._size); ub.update();
                this._stepParams.push(ub);
            }
        }
        let pingPong = false;
        for (let i = 0; i < logSize; ++i) {
            pingPong = !pingPong;
            this._horizontalStepIFFT[0].setUniformBuffer("params", this._stepParams[i]);
            this._horizontalStepIFFT[0].setTexture("InputBuffer", pingPong ? input : buffer, false);
            this._horizontalStepIFFT[0].setStorageTexture("OutputBuffer", pingPong ? buffer : input);
            ComputeHelper.Dispatch(this._horizontalStepIFFT[0], this._size, this._size, 1);
        }
        for (let i = 0; i < logSize; ++i) {
            pingPong = !pingPong;
            this._verticalStepIFFT[0].setUniformBuffer("params", this._stepParams[i]);
            this._verticalStepIFFT[0].setTexture("InputBuffer", pingPong ? input : buffer, false);
            this._verticalStepIFFT[0].setStorageTexture("OutputBuffer", pingPong ? buffer : input);
            ComputeHelper.Dispatch(this._verticalStepIFFT[0], this._size, this._size, 1);
        }

        if (pingPong) {
            ComputeHelper.CopyTexture(buffer, input, this._engine);
        }

        this._permute.setTexture("InputBuffer", input, false);
        this._permute.setStorageTexture("OutputBuffer", buffer);

        ComputeHelper.Dispatch(this._permute, this._size, this._size, 1);

        ComputeHelper.CopyTexture(buffer, input, this._engine);
    }

    public dispose(): void {
        this._precomputedData.dispose();
        this._params.dispose();
    }

    private _createComputeShaders(): void {
        for (let i = 0; i < 2; ++i) {
            this._horizontalStepIFFT[i] = new BABYLON.ComputeShader("horizontalStepIFFT", this._engine, { computeSource: fftInverseFFTCS }, {
                bindingsMapping: {
                    "params": { group: 0, binding: 1 },
                    "PrecomputedData": { group: 0, binding: 3 },
                    "InputBuffer": { group: 0, binding: 5 },
                    "OutputBuffer": { group: 0, binding: 6 },
                },
                entryPoint: "horizontalStepInverseFFT"
            });

            this._horizontalStepIFFT[i].setUniformBuffer("params", this._params);
            this._horizontalStepIFFT[i].setTexture("PrecomputedData", this._precomputedData, false);

            this._verticalStepIFFT[i] = new BABYLON.ComputeShader("verticalStepIFFT", this._engine, { computeSource: fftInverseFFT2CS }, {
                bindingsMapping: {
                    "params": { group: 0, binding: 1 },
                    "PrecomputedData": { group: 0, binding: 3 },
                    "InputBuffer": { group: 0, binding: 5 },
                    "OutputBuffer": { group: 0, binding: 6 },
                },
                entryPoint: "verticalStepInverseFFT"
            });

            this._verticalStepIFFT[i].setUniformBuffer("params", this._params);
            this._verticalStepIFFT[i].setTexture("PrecomputedData", this._precomputedData, false);
        }

        this._permute = new BABYLON.ComputeShader("permute", this._engine, { computeSource: fftInverseFFT3CS }, {
            bindingsMapping: {
                "InputBuffer": { group: 0, binding: 5 },
                "OutputBuffer": { group: 0, binding: 6 },
            },
            entryPoint: "permute"
        });
    }
}
