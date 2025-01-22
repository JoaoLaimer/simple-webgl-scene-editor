import modules from "./modules.js";

const canvas = document.querySelector('canvas');
const gl = canvas.getContext('webgl');

if (!gl) {
    throw new Error('WebGL not supported');
}

const vertexShaderSource = `
    attribute vec3 position;
    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;

    void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const fragmentShaderSource = `
    precision highp float;
    void main() {
        gl_FragColor = vec4(1, 0.5, 0.5, 1);
    }
`;

const vertexShader = modules.compileShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
const fragmentShader = modules.compileShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);


const program = modules.createProgram(gl, vertexShader, fragmentShader);
gl.useProgram(program);

const positionLocation = gl.getAttribLocation(program, 'position');
const modelViewMatrixLocation = gl.getUniformLocation(program, 'modelViewMatrix');
const projectionMatrixLocation = gl.getUniformLocation(program, 'projectionMatrix');

const projectionMatrix = glMatrix.mat4.create();
glMatrix.mat4.perspective(projectionMatrix, Math.PI / 4, canvas.width / canvas.height, 0.1, 100.0);

const modelViewMatrix = glMatrix.mat4.create();
glMatrix.mat4.translate(modelViewMatrix, modelViewMatrix, [0, 0, -5]);

const objBuffer = gl.createBuffer();


