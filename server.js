const express = require('express');

const app = express();

app.use(express.static('translation'));

app.listen(3000);