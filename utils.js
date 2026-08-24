import fs from 'node:fs';

export const makeDirectory = (path) =>
    new Promise((resolve) => {
        fs.mkdir(path, () => {
            return resolve();
        });
    });

export const readFile = (path, type) =>
    new Promise((resolve, reject) => {
        fs.readFile(path, type, (err, data) => {
            if (err) return reject(err);

            return resolve(data);
        });
    });

export const writeFile = (path, data) =>
    new Promise((resolve, reject) => {
        fs.writeFile(path, data, (err, res) => {
            if (err) return reject(err);

            return resolve(res);
        });
    });

export const writeOnSameLine = async (message, fn) => {
    process.stdout.write(`${message}\r`);
};

export const encodeURIPath = (path) => {
    path = path.split('\\').join('/');
    return encodeURI(path);
};

export const clearConsole = () => {
    process.stdout.write('\x1b[2J');
    process.stdout.write('\x1b[0f');
};

//c4Ref is the adrianvlupu/C4-PlantUML git ref that the generated .puml !include urls point at.
//that repo only publishes branches for older releases, so newer jars fall back to 'latest'
//(see c4PlantumlRef) rather than producing a 404 include.
export const plantumlVersions = [
    {
        version: '1.2022.3',
        jar: 'plantuml-1.2022.3.jar'
    },
    {
        version: '1.2024.7',
        jar: 'plantuml-1.2024.7.jar'
    },
    {
        version: '1.2026.6',
        isLatest: true,
        jar: 'plantuml-1.2026.6.jar'
    }
];

export const c4PlantumlRef = (ver) => (ver && ver.c4Ref) || 'latest';

//docsify v5 ships a core theme plus optional add-ons, replacing the v4 lib/themes stylesheets.
//keys are the v4 theme file names so old configs can be mapped onto their v5 equivalent.
export const DOCSIFY_V5_THEME_ADDONS = {
    vue: '//cdn.jsdelivr.net/npm/docsify@5/dist/themes/addons/vue.min.css',
    dark: '//cdn.jsdelivr.net/npm/docsify@5/dist/themes/addons/core-dark.min.css'
};

export const DEFAULT_WEB_THEME = DOCSIFY_V5_THEME_ADDONS.vue;
