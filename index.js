const { app } = require('./server');

const PORT = process.env.PORT || 8080;

app.listen(PORT, () => {
    console.log(`A/B Experimentation System running on port ${PORT}`);
});
