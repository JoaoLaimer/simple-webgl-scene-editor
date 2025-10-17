const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(express.json());

const objFolder = "./static/obj/";
const mtlFolder = "./static/mtl/";

var objFiles = [];
var mtlFiles = [];

function getFiles(folder) {
    fs.readdir(folder, (err, files) => {
        files.forEach(file => {
            file.split('.').forEach((part, i) => {
                if (part == "obj") {
                  objFiles.push(file);
                }
                if (part == "mtl") {
                    mtlFiles.push(file);
                }
            });
        });
    });
}

getFiles(objFolder);
getFiles(mtlFolder);

app.get('/objs', (req, res) => {
    res.json(objFiles);
});

app.get('/mtls', (req, res) => {
    res.json(mtlFiles);
});

app.post('/save', (req, res) => {
    fs.writeFile("save.json", JSON.stringify(req.body), function(err) {
        if(err) {
            return console.log(err);
        }
        console.log("The file was saved!");
    });
    res.send('ok');
});

app.get('/load', (req, res) => {
    fs.readFile("save.json", function(err, data) {
        if(err) {
            return console.log(err);
        }
        res.send(data);
    });
});

app.use(express.static('static'));

app.listen(8000);