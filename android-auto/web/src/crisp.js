import { ShaderChunk } from 'three';

/* Every texture is read a little finer than the chip would choose by itself: walls, paving and signs stay crisp at an angle, and the four samples per pixel keep them from sparkling. */
ShaderChunk.map_fragment = ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -.6 )');
