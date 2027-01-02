// @ts-nocheck
// The parts of Babylon.js the game uses, and only those. Importing '@babylonjs/core' whole put every part of the engine
// in the download (physics, XR, GUI helpers, hundreds of unused shaders): about 9 MB. Code here imports
// `* as BABYLON from '../babylon'` instead. A Babylon class not listed below is simply missing (undefined), so add it here
// when you start using one; a feature that hangs on the scene or engine (picking, shadows, thin instances, edges...) is
// switched on by one of the side-effect imports at the bottom.
export { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
export { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
export { Camera } from '@babylonjs/core/Cameras/camera';
export { Axis } from '@babylonjs/core/Maths/math.axis';
export { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
export { Matrix, Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
export { Scalar } from '@babylonjs/core/Maths/math.scalar';
export { FromHalfFloat } from '@babylonjs/core/Misc/halfFloat';   // the WebGPU ocean reads its height map back
export { BakedVertexAnimationManager } from '@babylonjs/core/BakedVertexAnimation/bakedVertexAnimationManager';
export { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
export { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
export { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray';
export { Frustum } from '@babylonjs/core/Maths/math.frustum';
export { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
export { Texture } from '@babylonjs/core/Materials/Textures/texture';
export { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
export { Effect } from '@babylonjs/core/Materials/effect';
export { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
export { Material } from '@babylonjs/core/Materials/material';
export { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
export { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
export { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
export { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
export { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
export { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
export { ComputeShader } from '@babylonjs/core/Compute/computeShader';
export { StorageBuffer } from '@babylonjs/core/Buffers/storageBuffer';
export { Buffer, VertexBuffer } from '@babylonjs/core/Buffers/buffer';
export { Constants } from '@babylonjs/core/Engines/constants';
export { Engine } from '@babylonjs/core/Engines/engine';
export { NullEngine } from '@babylonjs/core/Engines/nullEngine';
export { ThinEngine } from '@babylonjs/core/Engines/thinEngine';
export { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
export { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
export { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
export { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
export { Light } from '@babylonjs/core/Lights/light';
export { PointLight } from '@babylonjs/core/Lights/pointLight';
export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
export { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
export { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
export { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
export { Geometry } from '@babylonjs/core/Meshes/geometry';
export { Mesh } from '@babylonjs/core/Meshes/mesh';
export { SubMesh } from '@babylonjs/core/Meshes/subMesh';
export { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
export { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
export { TransformNode } from '@babylonjs/core/Meshes/transformNode';
export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
export { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
export { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
export { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
export { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
export { Ray } from '@babylonjs/core/Culling/ray';
export { Scene } from '@babylonjs/core/scene';

// features that hang on the scene or engine
import '@babylonjs/core/Culling/ray';                                          // scene.pickWithRay, createPickingRay
import '@babylonjs/core/Meshes/thinInstanceMesh';                              // the crew, trees, rocks
import '@babylonjs/core/Meshes/instancedMesh';                                 // mesh.createInstance
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';         // shadows are drawn at all
import '@babylonjs/core/Particles/particleSystemComponent';                    // smoke, spray, chips
import '@babylonjs/core/Rendering/edgesRenderer';                              // the raid's selection outlines
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent';       // the raid's ambient occlusion
import '@babylonjs/core/Rendering/prePassRendererSceneComponent';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Animations/animatable';                               // the crew's animation groups (loaded, then baked)
import '@babylonjs/core/Loading/loadingScreen';                                // the model loader asks the engine for it
import '@babylonjs/core/Engines/Extensions/index';                             // the engine's texture, render-target, query... calls
import '@babylonjs/core/Engines/WebGPU/Extensions/index';
// the glTF model loader, with only the extensions our models use (the full set brought interactivity graphs, Gaussian
// splats and audio along with it)
import '@babylonjs/loaders/glTF/glTFFileLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_transform';
export { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
