const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();

const folder = "./static";

var objFiles = [];

fs.readdir(folder, (err, files) => {
    files.forEach(file => {
        file.split('.').forEach((part, i) => {
            if (part == "obj") {
              objFiles.push(file);
            }
        });
    });
});

app.get('/objs', (req, res) => {
    res.json(objFiles);
});

app.use(express.static('static'));

app.listen(8000);