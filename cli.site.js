const chalk = require('chalk');
const path = require('path');
const express = require('express');
const app = express();

module.exports = (currentConfiguration, program) => {
    if (!currentConfiguration.DIST_FOLDER) return console.log(chalk.red('No destination folder configured'));

    const port = program.port || currentConfiguration.WEB_PORT;
    //mounted with `use` rather than a '/*' route: express 5 rejects bare wildcard paths
    app.use(express.static(path.join(currentConfiguration.DIST_FOLDER)));

    return new Promise((resolve, reject) => {
        app.listen(port, () => {
            console.log('serving your docsify site');
            console.log(
                `go to ${chalk.green('http://localhost:' + (program.port || currentConfiguration.WEB_PORT))}`
            );
        });
    });
};
