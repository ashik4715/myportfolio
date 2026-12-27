A Personal Curriculum Vitae Web Project using React JavaScript correleted With React-MDL and React-Router-DOM.
This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `yarn start`

Runs the app in the development mode.<br />
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br />
You will also see any lint errors in the console.

### `yarn test`

Launches the test runner in the interactive watch mode.<br />
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `yarn build`

Builds the app for production to the `build` folder.<br />
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br />
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `yarn eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (Webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

## Professor outreach tool

An extra tab on `/sys-architecture` that finds professors, summarises their papers, drafts emails and exports a tailored CV. It always appears under `npm start`. The public site has it only after the online setup below.

1. Create `.env.local` in the project root (git ignores it):

   ```
   OPENALEX_API_KEY=...    # free: https://openalex.org/settings/api
   NVIDIA_API_KEY=...      # free trial: https://build.nvidia.com
   ANTHROPIC_API_KEY=...   # optional, used instead of NVIDIA when set; paid; or run `ant auth login`: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
   ```

   Never prefix these with `REACT_APP_`: that would publish them. `OUTREACH_LLM=nim|claude` forces one, `NIM_MODEL` picks another NVIDIA model.

2. Run `npm run outreach` in one terminal and `npm start` in another.
3. Open `http://localhost:3000/myportfolio/#/sys-architecture` and choose **Outreach**.

CV and email facts come only from `src/data/masterProfile.json`. Drafts are kept in your browser. Tests: `npm run test:outreach` and `npm test`.

### Use it from the public site

GitHub Pages cannot hold a secret, so a Vercel function (`api/[action].mjs`) keeps the keys and asks for a password.

1. Import this repository as a project on Vercel. Under **Settings > Environment Variables** add `NVIDIA_API_KEY`, `OPENALEX_API_KEY` and `OUTREACH_PASSWORD` (at least 14 characters, not used anywhere else). Redeploy.
2. Add the project's address, which is not secret, to `.env.local`: `REACT_APP_OUTREACH_API=https://YOUR-PROJECT.vercel.app`
3. Run `npm run deploy`, then open `https://ashik4715.github.io/myportfolio/#/sys-architecture?outreach`.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: https://facebook.github.io/create-react-app/docs/code-splitting

### Analyzing the Bundle Size

This section has moved here: https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size

### Making a Progressive Web App

This section has moved here: https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app

### Advanced Configuration

This section has moved here: https://facebook.github.io/create-react-app/docs/advanced-configuration

### Deployment

This section has moved here: https://facebook.github.io/create-react-app/docs/deployment

### `yarn build` fails to minify

This section has moved here: https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify
