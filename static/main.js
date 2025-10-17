"use strict";

import { parseOBJ, setupModelsButtons, parseMTL, parseMapArgs, makeIndexIterator, makeUnindexedIterator, subtractVector2, generateTangents } from "./modules.js";

async function main() {
    const canvas = document.querySelector("#canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) {
        return;
    }

    const select = document.querySelector("select");
    const save = document.getElementById("Save");
    const load = document.getElementById("Load");    

    const obj = await loadModels();
    const mtl = await loadMtl();

    const totalObjects = obj.geometries.length;
    console.log(mtl);
    console.log(obj);

    async function loadModels()
    {
      const response = await fetch('./objs');
      const json = await response.json();
      var objects = {geometries: [], materialLibs: []};
      for(let i = 0; i < json.length; i++)
      {
        const res = await fetch(`./obj/${json[i]}`);
        const text = await res.text();
        
        var obj = parseOBJ(text);
        objects.geometries.push(obj.geometries[0]);
        objects.materialLibs.push(obj.materialLibs[0]);

      }
      return objects;
  }

  async function loadMtl()
  {
    const response = await fetch('./mtls');
    const json = await response.json();

    var materials = [];
    for(let i = 0; i < json.length; i++)
    {
      const res = await fetch(`./mtl/${json[i]}`);
      const text = await res.text();
      
      var mtl = parseMTL(text);
      materials.push(mtl);
    }
    return materials;
  }
  
  const textures = {
    defaultWhite: twgl.createTexture(gl, {src: [255, 255, 255, 255]}),
    defaultNormal: twgl.createTexture(gl, {src: [127, 127, 255, 0]}),
  };
  mtl.forEach( (materials) => {
    for (const material of Object.values(materials)) {
      Object.entries(material)
        .filter(([key]) => key.endsWith('Map'))
        .forEach(([key, filename]) => {
          let texture = textures[filename];
          if (!texture) {
            const textureHref = "./furniturebits_texture.png"
            texture = twgl.createTexture(gl, {src: textureHref, flipY: true});
            textures[filename] = texture;
          }
          material[key] = texture;
        });
    }
  });

  mtl.forEach((material) => {
    Object.values(material).forEach((m) => {
      m.shininess = 25;
      m.specular = [3, 2, 1];
    });
  });

  const vs = `#version 300 es
  in vec4 a_position;
  in vec3 a_normal;
  in vec3 a_tangent;
  in vec2 a_texcoord;
  in vec4 a_color;

  uniform mat4 u_projection;
  uniform mat4 u_view;
  uniform mat4 u_world;
  uniform vec3 u_viewWorldPosition;

  out vec3 v_normal;
  out vec3 v_tangent;
  out vec3 v_surfaceToView;
  out vec2 v_texcoord;
  out vec4 v_color;

  void main() {
    vec4 worldPosition = u_world * a_position;
    gl_Position = u_projection * u_view * worldPosition;
    v_surfaceToView = u_viewWorldPosition - worldPosition.xyz;

    mat3 normalMat = mat3(u_world);
    v_normal = normalize(normalMat * a_normal);
    v_tangent = normalize(normalMat * a_tangent);

    v_texcoord = a_texcoord;
    v_color = a_color;
  }
  `;

  const fs = `#version 300 es
  precision highp float;

  in vec3 v_normal;
  in vec3 v_tangent;
  in vec3 v_surfaceToView;
  in vec2 v_texcoord;
  in vec4 v_color;

  uniform vec3 diffuse;
  uniform sampler2D diffuseMap;
  uniform vec3 ambient;
  uniform vec3 emissive;
  uniform vec3 specular;
  uniform sampler2D specularMap;
  uniform float shininess;
  uniform sampler2D normalMap;
  uniform float opacity;
  uniform vec3 u_lightDirection;
  uniform vec3 u_ambientLight;

  out vec4 outColor;

  void main () {
    vec3 normal = normalize(v_normal) * ( float( gl_FrontFacing ) * 2.0 - 1.0 );
    vec3 tangent = normalize(v_tangent) * ( float( gl_FrontFacing ) * 2.0 - 1.0 );
    vec3 bitangent = normalize(cross(normal, tangent));

    mat3 tbn = mat3(tangent, bitangent, normal);
    normal = texture(normalMap, v_texcoord).rgb * 2. - 1.;
    normal = normalize(tbn * normal);

    vec3 surfaceToViewDirection = normalize(v_surfaceToView);
    vec3 halfVector = normalize(u_lightDirection + surfaceToViewDirection);

    float fakeLight = dot(u_lightDirection, normal) * .5 + .5;
    float specularLight = clamp(dot(normal, halfVector), 0.0, 1.0);
    vec4 specularMapColor = texture(specularMap, v_texcoord);
    vec3 effectiveSpecular = specular * specularMapColor.rgb;

    vec4 diffuseMapColor = texture(diffuseMap, v_texcoord);
    vec3 effectiveDiffuse = diffuse * diffuseMapColor.rgb * v_color.rgb;
    float effectiveOpacity = opacity * diffuseMapColor.a * v_color.a;

    outColor = vec4(
        emissive +
        ambient * u_ambientLight +
        effectiveDiffuse * fakeLight +
        effectiveSpecular * pow(specularLight, shininess),
        effectiveOpacity);
  }
  `;

    twgl.setAttributePrefix("a_");

    var programInfo = twgl.createProgramInfo(gl, [vs, fs]);

    const defaultMaterial = {
      diffuse: [1, 1, 1],
      diffuseMap: textures.defaultWhite,
      normalMap: textures.defaultNormal,
      ambient: [0, 0, 0],
      specular: [1, 1, 1],
      specularMap: textures.defaultWhite,
      shininess: 400,
      opacity: 1,
    };
    
    function loadObj(index)
    {
        const model = getModel(index)
        const parts = model.geometries.map(({material, data}) => {
          
          if (data.color) {
            if (data.position.length === data.color.length) {
              data.color = { numComponents: 3, data: data.color };
            }
          } else {
            data.color = { value: [1, 1, 1, 1] };
          }
      
          if (data.texcoord && data.normal) {
            data.tangent = generateTangents(data.position, data.texcoord);
          } else {
            data.tangent = { value: [1, 0, 0] };
          }
      
          if (!data.texcoord) {
            data.texcoord = { value: [0, 0] };
          }
      
          if (!data.normal) {
            data.normal = { value: [0, 0, 1] };
          }
          const bufferInfo = twgl.createBufferInfoFromArrays(gl, data);
          const vao = twgl.createVAOFromBufferInfo(gl, programInfo, bufferInfo);

          return {
            material: {
              ...defaultMaterial,
              ...mtl[index][material],
            },
            bufferInfo,
            vao,
          };
        });

        return parts;

    }

    function getExtents(positions) {
        const min = positions.slice(0, 3);
        const max = positions.slice(0, 3);
        for (let i = 3; i < positions.length; i += 3) {
          for (let j = 0; j < 3; ++j) {
            const v = positions[i + j];
            min[j] = Math.min(v, min[j]);
            max[j] = Math.max(v, max[j]);
          }
        }
        return {min, max};
      }
    
    function getGeometriesExtents(geometries) {
    return geometries.reduce(({min, max}, {data}) => {
        const minMax = getExtents(data.position);
        return {
        min: min.map((min, ndx) => Math.min(minMax.min[ndx], min)),
        max: max.map((max, ndx) => Math.max(minMax.max[ndx], max)),
        };
    }, {
        min: Array(3).fill(Number.POSITIVE_INFINITY),
        max: Array(3).fill(Number.NEGATIVE_INFINITY),
    });
    }
      
    function centerModel(model) {
        const extents = getGeometriesExtents(model.geometries);
        const range = m4.subtractVectors(extents.max, extents.min);
        const objOffset = m4.scaleVector(
        m4.addVectors(
            extents.min,
            m4.scaleVector(range, 0.5)),
        -1);

        return objOffset;
    }

    var modelsInCanvas = [];

    save.onclick = async function(){
      var save = [];
      modelsInCanvas.forEach((model) => {
        let item = (({model,objOffset,parts, ...resto}) => resto)(model);
        save.push(item);
      });
      let response = await fetch('/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(save),
      })
      console.log(response);
      console.log(save);
    }

    function createCanvasObject(index)
    {
      var model = getModel(index);
      var objOffset = centerModel(model);
      var parts = loadObj(index);

      return {
        model : model,
        objOffset : objOffset,
        parts : parts,
        id : model.geometries[0].object,
        translation : [0, 0, 0],
        rotation : [0, 0, 0],
        scale : [1, 1, 1],
        index : index,
      }
    }

    function loadCanvasObject(object)
    {
      var model = getModel(object.index);
      var objOffset = centerModel(model);
      var parts = loadObj(object.index);

      return {
        model : model,
        objOffset : objOffset,
        parts : parts,
        id : model.geometries[0].object,
        translation : object.translation,
        rotation : object.rotation,
        scale : object.scale,
        index : object.index,
      }
    }

    load.onclick = async function(){
      let response = await fetch('/load');
      let data = await response.json();
      console.log(data);
      data.forEach((object) => {
        var model = loadCanvasObject(object);
        modelsInCanvas.push(model);
        console.log(model);
        insertOptionToSelector(model.model.geometries[0].object);
      });
      console.log(setTransformations(0));
      requestAnimationFrame(renderCanvas);
    }

    function getModel(index)
    {
        return {geometries: [obj.geometries[index]], materialLibs: [obj.materialLibs[index]]};
    }
    function getSelectedModel()
    {
        var id = select.selectedIndex;
        return id;
    }

    function insertOptionToSelector(option)
    {
        var opt = document.createElement('option');
        opt.value = option;
        opt.innerHTML = option;
        select.appendChild(opt);
    }

    function radToDeg(r) {
        return r * 180/ Math.PI;
    }
    function degToRad(d) {
        return d * Math.PI / 180;
    }

    //console.log(getModel(0))

    var translation = [0, 0, 0];
    var rotation = [degToRad(0), degToRad(0), degToRad(0)];
    var scale = [1, 1, 1];

    webglLessonsUI.setupSlider("#x",      {value: translation[0], slide: updatePosition(0), max: 100, min: -100, step: 0.01});
    webglLessonsUI.setupSlider("#y",      {value: translation[1], slide: updatePosition(1), max: 100, min: -100, step: 0.01});
    webglLessonsUI.setupSlider("#z",      {value: translation[2], slide: updatePosition(2), max: 100, min: -100, step: 0.01});
    webglLessonsUI.setupSlider("#angleX", {value: radToDeg(rotation[0]), slide: updateRotation(0), max: 360});
    webglLessonsUI.setupSlider("#angleY", {value: radToDeg(rotation[1]), slide: updateRotation(1), max: 360});
    webglLessonsUI.setupSlider("#angleZ", {value: radToDeg(rotation[2]), slide: updateRotation(2), max: 360});
    webglLessonsUI.setupSlider("#scaleX", {value: scale[0], slide: updateScale(0), min: 0.01, max: 5, step: 0.01, precision: 2});
    webglLessonsUI.setupSlider("#scaleY", {value: scale[1], slide: updateScale(1), min: 0.01, max: 5, step: 0.01, precision: 2});
    webglLessonsUI.setupSlider("#scaleZ", {value: scale[2], slide: updateScale(2), min: 0.01, max: 5, step: 0.01, precision: 2});
    
    function updatePosition(index) {
        return function(event, ui) {
          translation[index] = ui.value;
          updateTransformations(getSelectedModel());
        };
      }
      
      function updateRotation(index) {
        return function(event, ui) {
          var angleInDegrees = ui.value;
          var angleInRadians = degToRad(angleInDegrees);
          rotation[index] = angleInRadians;
          updateTransformations(getSelectedModel());
        };
      }
    
      function updateScale(index) {
        return function(event, ui) {
          scale[index] = ui.value;
          updateTransformations(getSelectedModel());
        };
      }
    
    function computeMatrix(viewProjectionMatrix, translation, xRotation, yRotation) {
        var matrix = m4.translate(viewProjectionMatrix,
            translation[0],
            translation[1],
            translation[2]);
        matrix = m4.xRotate(matrix, xRotation);
        return m4.yRotate(matrix, yRotation);
      }

    function isDuplicateInCanvas(model)
    {
      var isDuplicate = false;
      modelsInCanvas.forEach((modelCanvas) => {
          if(modelCanvas.id == model.id)
          {
              isDuplicate = true;
          }
      });
      
      return isDuplicate;
    }

    

    var buttonArray = setupModelsButtons(obj.geometries);
    buttonArray.forEach((button, index) => {
        button.onclick = function(){
            var model = createCanvasObject(index);
            console.log(index);
            if(isDuplicateInCanvas(model))
            {
                return;
            }
            modelsInCanvas.push(model);
            insertOptionToSelector(model.model.geometries[0].object);
            requestAnimationFrame(renderCanvas);
            console.log(modelsInCanvas);
        }
    });

    function updateTransformations(index){
        modelsInCanvas[index].translation = translation;
        modelsInCanvas[index].rotation = rotation;
        modelsInCanvas[index].scale = scale;

    }

    function setTransformations(index){
        document.querySelector("#x input").value = modelsInCanvas[index].translation[0];
        document.querySelector("#y input").value = modelsInCanvas[index].translation[1];
        document.querySelector("#z input").value = modelsInCanvas[index].translation[2];
        document.querySelector("#angleX input").value = radToDeg(modelsInCanvas[index].rotation[0]);
        document.querySelector("#angleY input").value = radToDeg(modelsInCanvas[index].rotation[1]);
        document.querySelector("#angleZ input").value = radToDeg(modelsInCanvas[index].rotation[2]);
        document.querySelector("#scaleX input").value = modelsInCanvas[index].scale[0];
        document.querySelector("#scaleY input").value = modelsInCanvas[index].scale[1];
        document.querySelector("#scaleZ input").value = modelsInCanvas[index].scale[2];

        translation = modelsInCanvas[index].translation;
        rotation = modelsInCanvas[index].rotation;
        scale = modelsInCanvas[index].scale;
    }

    select.addEventListener('change', function(){
      var index = getSelectedModel();
      setTransformations(index);
    });

    requestAnimationFrame(renderModelSelection);
    renderCanvas();

    function drawCanvas(sharedUniforms){

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      for (const object of modelsInCanvas) {
      
        var matrix = m4.translate(sharedUniforms.u_world,
          object.translation[0] * 0.1,
          object.translation[1] * 0.1,
          object.translation[2] * 0.1)
        matrix = m4.xRotate(matrix, object.rotation[0]);
        matrix = m4.yRotate(matrix, object.rotation[1]);
        matrix = m4.zRotate(matrix, object.rotation[2]);
        matrix = m4.scale(matrix, object.scale[0], object.scale[1], object.scale[2]);
        matrix = m4.translate(matrix, ...object.objOffset);
        gl.useProgram(programInfo.program);
        twgl.setUniforms(programInfo, sharedUniforms);
        twgl.setUniforms(programInfo, {
          u_world : matrix,
        });
      
        for (const {material, bufferInfo, vao} of object.parts) {
          // set the attributes for this part.
          gl.bindVertexArray(vao);
          // calls gl.uniform
          twgl.setUniforms(programInfo, material);
          twgl.drawBufferInfo(gl, bufferInfo);
        }
      }
    }
    function drawModelSelection(worldMatrix, sharedUniforms, objOffset, index, time)
    {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        worldMatrix = computeMatrix(worldMatrix, [0, 0, 0], 0, time); //SPHERE PLACEHOLDER
        worldMatrix = m4.translate(worldMatrix, ...objOffset)

        gl.useProgram(programInfo.program);
        twgl.setUniforms(programInfo, sharedUniforms)
        twgl.setUniforms(programInfo, {
            u_world : worldMatrix,
        });

        var parts = loadObj(index)
        for (const {material, bufferInfo, vao} of parts) {
            // set the attributes for this part.
            gl.bindVertexArray(vao);
            // calls gl.uniform
            twgl.setUniforms(programInfo,
              material
            );
            twgl.drawBufferInfo(gl, bufferInfo);
          }
    }
    function renderCanvas(time)
    {
        time = time * 0.0005;
        twgl.resizeCanvasToDisplaySize(gl.canvas);
        
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.SCISSOR_TEST);

        var cameraPosition = [5, 5, 0];
        var target = [0,0,0];
        var up = [0,1,0];


        var canvasWidth = gl.canvas.clientWidth * 0.8;
        var aspect = canvasWidth / gl.canvas.clientHeight;
        var near = 1;
        var far = 2000;
        var fieldOfViewRadians = degToRad(90);

        var perpectiveObjectProjectionMatrix = m4.perspective(fieldOfViewRadians, aspect, near, far);

        var cameraMatrix = m4.lookAt(cameraPosition, target, up);

        var viewMatrix = m4.inverse(cameraMatrix);

        var worldMatrix = m4.translation(0,0,0);

        const sharedUniforms = {
          u_lightDirection: m4.normalize([-1, 3 ,5]),
          u_view: viewMatrix,
          u_projection: perpectiveObjectProjectionMatrix,
          u_world : worldMatrix,
          u_viewWorldPositon : cameraMatrix,
        };

        gl.viewport(gl.canvas.clientWidth * 0.2, 0, canvasWidth, gl.canvas.height);
        gl.scissor(gl.canvas.clientWidth * 0.2, 0, canvasWidth, gl.canvas.height);
        gl.clearColor(0, 0, 0, 0.3);
        
        
        drawCanvas(sharedUniforms);
        requestAnimationFrame(renderCanvas);
        
    }
    function renderModelSelection(time){
        time = time * 0.0005;

        twgl.resizeCanvasToDisplaySize(gl.canvas);
        
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.SCISSOR_TEST);

        var cameraPosition = [0, 0, 4];
        var target = [0,0,0];
        var up = [0,1,0];


        var fieldOfViewRadians = degToRad(90);
        const objectSelectionWidth = gl.canvas.clientWidth * 0.1;
        var aspect = objectSelectionWidth / gl.canvas.clientHeight * totalObjects/2;
        var near = 1;
        var far = 2000;

        var perpectiveObjectProjectionMatrix = m4.perspective(fieldOfViewRadians, aspect, near, far);
        var cameraMatrix = m4.lookAt(cameraPosition, target, up);
        var viewMatrix = m4.inverse(cameraMatrix);
        //var viewProjectionMatrix = m4.multiply(projectionMatrix, viewMatrix);


        const {width, height} = canvas;

        const leftWidth = width * 0.2 | 0;

        const sharedUniforms = {
            u_lightDirection: m4.normalize([-1, 3 ,5]),
            u_view: viewMatrix,
            u_projection: perpectiveObjectProjectionMatrix,
            u_viewWorldPositon: cameraMatrix,
        };
       
        let modelCount = 0
        for(let j = 0; j < totalObjects/2; j++)
        {   
            const rows = totalObjects/2
            const margin = 20 * (1/totalObjects);
            const xSize = leftWidth/2 - margin;
            const ySize = height/rows - margin;
            
            for(let i = 0; i < 2; i++)
            {
                const model = getModel(modelCount);
                const objOffset = centerModel(model);
                let worldMatrix = m4.translation(0,0,0);
                const x = i * (leftWidth/2) + margin;
                const y = ((height/rows) * (-1*j)) + (height - ySize);
                gl.viewport(x, y, xSize, ySize);
                gl.scissor(x, y, xSize, ySize)
                gl.clearColor( 0, 0, 0, 0.2);
                
                drawModelSelection(worldMatrix, sharedUniforms, objOffset, modelCount, time);
                modelCount++;

            }
        }

        requestAnimationFrame(renderModelSelection);
    }
}

main();