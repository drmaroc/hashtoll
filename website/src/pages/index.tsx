// SPDX-License-Identifier: Apache-2.0
import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import CodeBlock from '@theme/CodeBlock';
import Heading from '@theme/Heading';
import Layout from '@theme/Layout';

import styles from './index.module.css';

const FEATURES: {title: string; text: string}[] = [
  {
    title: 'Self-hosted',
    text: 'Your server issues and checks every challenge. No request leaves for a third-party service, and there is nothing to sign up for.',
  },
  {
    title: 'Private by design',
    text: 'No cookie, no fingerprinting, no tracking. The server stores nothing but the challenges already used, until they expire.',
  },
  {
    title: 'Nothing to solve',
    text: 'No images, no puzzle: the browser does the work in the background while the visitor fills in the form.',
  },
  {
    title: 'One refusal',
    text: 'Every failed check gets the same 400 HASHTOLL_FAILED, so a client learns nothing about why it was refused.',
  },
  {
    title: 'Stateless issuing',
    text: 'A challenge is signed, not stored: any instance that holds the key can check it.',
  },
  {
    title: 'A protocol, with test cases',
    text: 'Java and TypeScript run the same shared test cases; any server that follows the protocol works with the browser packages.',
  },
];

const SERVER = `@PostMapping("/sign-up")
@HashtollRequired
ResponseEntity<Void> signUp(@RequestBody SignUp form) { … }`;

const BROWSER = `<form method="post" action="/sign-up">
  <input name="email" type="email" required />
  <Hashtoll
    challengeUrl="/hashtoll/challenge"
    onStateChange={setState}
  />
  <button disabled={state !== "ready"}>Sign up</button>
</form>`;

export default function Home(): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout description={siteConfig.tagline}>
      <header className={styles.hero}>
        <div className="container">
          <img className={styles.logo} src={useBaseUrl('/logo.svg')} alt="" width={96} height={96} />
          <Heading as="h1" className={styles.title}>
            {siteConfig.title}
          </Heading>
          <p className={styles.tagline}>{siteConfig.tagline}</p>
          <p className={styles.subtitle}>No puzzle for the visitor, no third party, no cookie, nothing personal stored.</p>
          <div className={styles.buttons}>
            <Link className="button button--primary button--lg" to="/docs/getting-started">
              Get started
            </Link>
            <Link className="button button--secondary button--outline button--lg" to="/docs">
              How it works
            </Link>
          </div>
        </div>
      </header>
      <main>
        <section className="container margin-vert--xl">
          <div className="row">
            <div className="col col--6">
              <Heading as="h2">On the server</Heading>
              <p>Mark the endpoints that need an answer. The Spring Boot starter serves the challenges and checks the answers.</p>
              <CodeBlock language="java">{SERVER}</CodeBlock>
            </div>
            <div className="col col--6">
              <Heading as="h2">In the form</Heading>
              <p>Add the component. It fetches a challenge, solves it, and puts the answer in a hidden field.</p>
              <CodeBlock language="tsx">{BROWSER}</CodeBlock>
            </div>
          </div>
        </section>
        <section className={styles.features}>
          <div className="container">
            <div className="row">
              {FEATURES.map(({title, text}) => (
                <div key={title} className="col col--4 margin-bottom--lg">
                  <Heading as="h3">{title}</Heading>
                  <p>{text}</p>
                </div>
              ))}
            </div>
            <p className={styles.note}>
              hashtoll makes mass submission costly; it does not tell a person from a program. Use it with a rate limit:
              see <Link to="/docs/security">Security</Link>.
            </p>
          </div>
        </section>
      </main>
    </Layout>
  );
}
