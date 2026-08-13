import inquirer from 'inquirer';
import joi from 'joi';
import chalk from 'chalk';
import fs from 'node:fs';
import path from 'node:path';
import fsextra from 'fs-extra';
import Configstore from 'configstore';

import { plantumlVersions, c4PlantumlRef, readFile, writeFile, makeDirectory } from './utils.js';

const validate = (schema) => (answers) => {
    //just in case
    if (joi.validate) {
        return !joi.validate(answers, schema).error;
    } else {
        return !schema.validate(answers).error;
    }
};

//c4Ref replaces {{plantumlVersion}} in the template: the placeholder feeds !include urls
//pointing at the C4-PlantUML repo, which is versioned separately from the jar
const generateTemplate = async (dir, projectName, c4Ref) => {
    const build = async (dir, parent) => {
        let files = fs.readdirSync(dir);
        for (const file of files) {
            if (fs.statSync(path.join(dir, file)).isDirectory()) {
                await makeDirectory(
                    path.join(
                        process.cwd(),
                        projectName,
                        dir.replace(path.join(import.meta.dirname, 'template'), ''),
                        file
                    )
                );
                await build(path.join(dir, file), dir);
            }
        }

        const mdFiles = files.filter((x) => path.extname(x).toLowerCase() === '.md');
        for (const mdFile of mdFiles) {
            await fsextra.copy(
                path.join(dir, mdFile),
                path.join(
                    process.cwd(),
                    projectName,
                    dir.replace(path.join(import.meta.dirname, 'template'), ''),
                    mdFile
                )
            );
        }
        const pumlFiles = files.filter((x) => path.extname(x).toLowerCase() === '.puml');
        for (const pumlFile of pumlFiles) {
            let fileContents = await readFile(path.join(dir, pumlFile));
            fileContents = fileContents.toString().replace(/{{plantumlVersion}}/g, c4Ref);
            await writeFile(
                path.join(
                    process.cwd(),
                    projectName,
                    dir.replace(path.join(import.meta.dirname, 'template'), ''),
                    pumlFile
                ),
                fileContents
            );
        }
        const otherFiles = files.filter(
            (x) => ['.md', '.puml'].indexOf(path.extname(x).toLowerCase()) === -1
        );
        for (const otherFile of otherFiles) {
            if (fs.statSync(path.join(dir, otherFile)).isDirectory()) continue;

            await fsextra.copy(
                path.join(dir, otherFile),
                path.join(
                    process.cwd(),
                    projectName,
                    dir.replace(path.join(import.meta.dirname, 'template'), ''),
                    otherFile
                )
            );
        }
    };

    await build(dir);
};

export default async () => {
    console.log('\nThis will create a new folder with the name of the project');

    let responses;

    responses = await inquirer.prompt({
        type: 'input',
        name: 'projectName',
        message: 'Project Name',
        validate: (answers) => {
            let isValid = validate(joi.string().trim().optional())(answers);
            if (isValid) {
                if (answers.indexOf('/') !== -1 || answers.indexOf('\\') !== -1) return false;

                //check if it already exists. returned rather than thrown: inquirer used to swallow a
                //throw from validate and show it as the error, but since v10 it rejects instead
                if (fs.existsSync(path.join(process.cwd(), answers))) {
                    let files = fs.readdirSync(path.join(process.cwd(), answers));
                    if (files.length > 0) return `Folder ${answers} is not empty`;
                }
                return true;
            }
            return false;
        }
    });
    let projectName = responses.projectName;

    responses = await inquirer.prompt({
        //inquirer renamed the 'list' prompt to 'select' in v10
        type: 'select',
        name: 'plantumlVersion',
        message: 'PlantUML version:',
        default: 'latest',
        choices: plantumlVersions
            .map((v) => {
                return {
                    name: v.version,
                    value: v.version
                };
            })
            .concat({
                name: 'latest (compatible with plantuml online server)',
                value: 'latest'
            })
    });
    let plantumlVersion = responses.plantumlVersion;
    let ver = plantumlVersions.find((v) => v.version === plantumlVersion);
    if (plantumlVersion === 'latest') ver = plantumlVersions.find((v) => v.isLatest);
    if (!ver) throw new Error(`PlantUML version ${plantumlVersion} not supported`);
    if (!ver.isLatest) {
        console.log(chalk.bold(chalk.yellow('WARNING:')));
        console.log(
            chalk.bold(
                chalk.yellow(
                    `Generating diagram images using the online plantuml server will break on version ${ver.version}.`
                )
            )
        );
        console.log(
            chalk.bold(chalk.yellow(`The build will generate diagram images using the included ${ver.jar}.`))
        );
        console.log(
            chalk.bold(
                chalk.yellow(
                    'Make sure you have java and graphviz installed (https://plantuml.com/starting).'
                )
            )
        );
    }

    responses = await inquirer.prompt({
        type: 'confirm',
        name: 'isVSCode',
        message: 'Include the VSCode autocomplete?',
        default: true
    });
    let isVSCode = responses.isVSCode;
    console.log(isVSCode);

    await makeDirectory(projectName);
    await generateTemplate(path.join(import.meta.dirname, 'template'), projectName, c4PlantumlRef(ver));

    let conf = new Configstore(
        path.join(process.cwd(), projectName).split(path.sep).splice(1).join('_'),
        {},
        { configPath: path.join(process.cwd(), projectName, '.c4builder') }
    );
    conf.set('plantumlVersion', plantumlVersion);
    conf.set('projectName', projectName);
    if (!ver.isLatest) conf.set('generateLocalImages', true);

    let readme = await readFile(path.join(import.meta.dirname, 'template', 'readme.md'));
    await writeFile(path.join(process.cwd(), projectName, 'README.MD'), `# ${projectName}\n\n${readme}`);

    if (isVSCode) {
        let snippets = await readFile(
            path.join(import.meta.dirname, 'vendor', 'C4-PlantUML', 'C4.code-snippets')
        );
        snippets = snippets.toString().replace(/{{plantumlVersion}}/g, c4PlantumlRef(ver));
        await makeDirectory(path.join(projectName, '.vscode'));
        await writeFile(path.join(process.cwd(), projectName, '.vscode', 'C4.code-snippets'), snippets);
    }

    console.log(chalk.green(`the project was created`));
    console.log(chalk.gray(`run the following commands`));
    console.log(`> cd ${projectName}`);
    console.log(`> c4builder`);
    console.log(chalk.gray(`the wizard will guide you through the rest of the configuration`));
    console.log(chalk.gray(`check out the ./${projectName}/docs folder created`));
    return;
};
