# Developer Tools Directory

**A reference guide to the 68 distinct software products and platforms named in the conversation**  
**Research checked:** 29 December 2026  
**Format:** Markdown (`.md`)

> **Scope and completeness note:** This directory covers every distinct product named in the two developer-tool lists in this conversation. It consolidates duplicate mentions and summarizes the publicly documented feature areas exposed by the vendors and maintainers. It is intended as a broad product-capability directory, not a claim that every menu item, command, API endpoint, extension, beta, plan-specific entitlement, or release-note change is reproduced here. Features can vary by version, operating system, edition, subscription, organization policy, and hosting model. The linked official documentation and feature pages are the source of truth for exact current availability.

## Contents

1. [Quick map of the developer toolchain](#1-quick-map-of-the-developer-toolchain)
2. [Research, documentation, and developer communities](#2-research-documentation-and-developer-communities)
3. [Code editors and integrated development environments](#3-code-editors-and-integrated-development-environments)
4. [AI coding assistants and agents](#4-ai-coding-assistants-and-agents)
5. [Version control, code hosting, and Git clients](#5-version-control-code-hosting-and-git-clients)
6. [API development, inspection, and connectivity](#6-api-development-inspection-and-connectivity)
7. [Database and backend administration](#7-database-and-backend-administration)
8. [Packages, registries, AI models, and reusable components](#8-packages-registries-ai-models-and-reusable-components)
9. [Containers, orchestration, CI/CD, and infrastructure](#9-containers-orchestration-cicd-and-infrastructure)
10. [Testing, debugging, observability, and code quality](#10-testing-debugging-observability-and-code-quality)
11. [Security testing](#11-security-testing)
12. [UI/UX design, graphics, and diagramming](#12-uiux-design-graphics-and-diagramming)
13. [Project management, documentation, and team communication](#13-project-management-documentation-and-team-communication)
14. [Operating-system, terminal, remote-access, and file-transfer tools](#14-operating-system-terminal-remote-access-and-file-transfer-tools)
15. [How the tools fit together](#15-how-the-tools-fit-together)
16. [Suggested toolsets by developer role](#16-suggested-toolsets-by-developer-role)
17. [Important selection and security checks](#17-important-selection-and-security-checks)
18. [Official source index](#18-official-source-index)

---

## 1. Quick map of the developer toolchain

| Work area | What the tools help a developer do | Examples in this directory |
|---|---|---|
| Learn and research | Look up language references, tutorials, known errors, and community answers | Stack Overflow, MDN, DevDocs |
| Write software | Edit files, navigate code, refactor, compile, run and debug applications | VS Code, Visual Studio, IntelliJ IDEA, PyCharm, Android Studio, Xcode, Eclipse, Cursor, Vim |
| Use AI assistance | Generate or explain code, make changes, run tests, and delegate coding tasks | GitHub Copilot, Claude Code, OpenAI Codex, Cursor |
| Track code history | Commit work, branch, merge, compare changes and collaborate | Git, GitHub, GitLab, GitHub Desktop, GitKraken, Sourcetree |
| Build and test APIs | Send HTTP or other protocol requests, define API contracts, mock and monitor services | Postman, Insomnia, Bruno, Swagger UI |
| Expose local services | Give a local development server a controlled public endpoint for testing | ngrok |
| Manage data | Query databases, inspect schemas, edit records and administer backends | DBeaver, pgAdmin, MySQL Workbench, TablePlus, Redis Insight, Supabase Studio |
| Reuse software | Find, install, publish and manage code packages and AI assets | npm, PyPI, Maven Central, NuGet, Docker Hub, Hugging Face Hub |
| Package applications | Build repeatable container images and multi-service development environments | Docker Desktop, Docker Hub, Docker Compose (part of Docker tooling) |
| Deploy and operate | Orchestrate services, automate pipelines and provision infrastructure | Kubernetes, Jenkins, GitHub Actions, Terraform |
| Validate and monitor | Test features, inspect browser behavior, catch production failures and review code quality | Jest, Playwright, Chrome DevTools, Sentry, SonarQube |
| Test application security | Intercept and analyze web traffic and test for vulnerabilities | Burp Suite |
| Design products | Design interfaces, prototypes, graphics, and technical diagrams | Figma, Illustrator, Photoshop, Penpot, draw.io |
| Coordinate a team | Plan work, document decisions and communicate | Jira, Linear, Trello, Notion, Confluence, Slack |
| Work with systems | Use shells, Linux, SSH, file transfer and operating-system diagnostics | Windows Terminal, PowerShell, Ubuntu, WSL, PuTTY, WinSCP, FileZilla, Process Monitor |

## 2. Research, documentation, and developer communities

### 2.1 Stack Overflow

**What it is:** A public question-and-answer community where developers ask specific programming questions and answer questions in areas they know.

**Main capabilities**
- Search questions and answers by keywords, tags, error text, technologies, and related terms.
- Ask focused questions with code samples, expected behavior, actual behavior, and error messages.
- Answer questions, comment to clarify details, edit posts, and suggest improvements.
- Use tags to categorize questions by language, framework, library, platform, or subject.
- Vote on posts; reputation reflects community trust and unlocks additional site privileges.
- Earn badges and participate in community moderation and review workflows as reputation and privileges allow.
- Save or follow useful information through account and notification features where available.
- Organizations can use the separate Stack Overflow for Teams product for private knowledge sharing; that is distinct from the public Q&A site.

**Best for:** A specific error, an unexpected language behavior, a narrow implementation question, or understanding how other programmers solved a similar problem. Always check the answer date and version context before reusing a solution.

**Official pages:** [Stack Overflow Help Center](https://stackoverflow.com/help) · [Tags](https://stackoverflow.com/help/tagging) · [Reputation and privileges](https://stackoverflow.com/help/whats-reputation)

### 2.2 GitHub

**What it is:** A cloud platform for hosting Git repositories and collaborating through the software-development lifecycle. GitHub is not Git itself; Git is the version-control system underneath it.

**Main capabilities**
- Create public or private repositories and manage files, branches, tags, releases, and repository settings.
- Review changes through pull requests, inline comments, approvals, branch protection, and merge controls.
- Track bugs and work with issues, labels, milestones, projects, discussions, and notifications.
- Automate builds, tests, release tasks, and deployments with GitHub Actions.
- Store and distribute packages with GitHub Packages; publish documentation and static sites with GitHub Pages.
- Work in cloud development environments with GitHub Codespaces.
- Manage organizations, teams, collaborators, access permissions, and enterprise policies.
- Use security features such as Dependabot, secret scanning, code scanning/CodeQL, dependency review, and security advisories, subject to plan and repository settings.
- Integrate with apps, webhooks, REST and GraphQL APIs, command-line tools, and developer environments.
- Use GitHub Copilot and other AI capabilities to explain, generate, review, and automate coding tasks.

**Best for:** Central source-code hosting, pull-request review, open-source collaboration, project tracking, automation, release management, and code security workflows.

**Official pages:** [What is GitHub?](https://docs.github.com/en/get-started/start-your-journey/what-is-github) · [GitHub Docs](https://docs.github.com/en) · [Features](https://github.com/features)

### 2.3 MDN Web Docs

**What it is:** A free reference and learning resource for open web technologies.

**Main capabilities**
- Reference pages for HTML elements, CSS properties and APIs, JavaScript language features, Web APIs, and browser technologies.
- Tutorials and learning paths for beginner, intermediate, and advanced web developers.
- Task-focused guides that explain how to implement web-platform features.
- Browser-compatibility data that helps developers check whether a feature works across browsers and versions.
- Code examples and interactive demonstrations on many reference pages.
- Explanations of accessibility, performance, security, networking, forms, graphics, and other web-development subjects.
- Community contribution processes, writing guidelines, and issue tracking through the MDN project.

**Best for:** Checking the correct behavior and syntax of web standards and browser APIs. Use it alongside the documentation for a specific framework or service.

**Official pages:** [MDN Web Docs](https://developer.mozilla.org/en-US/docs/MDN) · [Web development tutorials](https://developer.mozilla.org/en-US/docs/Learn_web_development)

### 2.4 DevDocs

**What it is:** A documentation browser that brings many developer-documentation sets into one searchable interface.

**Main capabilities**
- Search across enabled documentation sets (docsets) from one place.
- Browse language, framework, library, and tool references without opening each vendor site separately.
- Enable or disable individual docsets to keep the reference library relevant.
- Use keyboard-oriented navigation and search shortcuts for faster lookup.
- Download documentation for offline use where supported by the application/browser setup.
- Keep frequently used API references in a single interface.

**Best for:** Fast lookup across multiple technologies, especially when a developer regularly switches between languages and libraries. It is an index/browser for documentation, not a replacement for the official source when details are ambiguous or outdated.

**Official pages:** [DevDocs](https://devdocs.io/) · [About and help](https://devdocs.io/about)

---

## 3. Code editors and integrated development environments

An **editor** focuses on writing and navigating files. An **IDE** usually bundles deeper language intelligence, project configuration, build tools, debuggers, test runners, and other development facilities. The boundary is not absolute: editors such as VS Code can gain many IDE capabilities through extensions.

### 3.1 Visual Studio Code (VS Code)

**What it is:** A lightweight, cross-platform source-code editor that can be extended for many programming languages and workflows.

**Main capabilities**
- Syntax highlighting, IntelliSense, code completion, snippets, formatting, multi-cursor editing, and search/replace.
- Code navigation such as go to definition, find references, symbol search, and language-aware refactoring when supported by the language extension.
- Integrated terminal, task runner, launch configurations, and debugger.
- Built-in Git support for change review, staging, commits, branches, worktrees, and merge-conflict resolution.
- Test Explorer and test integration supplied by language/framework extensions.
- Extensions for languages, debuggers, formatters, linters, themes, remote development, containers, and cloud services.
- Workspace settings, profiles, keyboard shortcuts, themes, snippets, and user/project-level configuration.
- Remote development workflows, including SSH, containers, and WSL through supported extensions/features.
- AI coding assistance in inline suggestions and chat/agent workflows, depending on enabled AI provider and plan.

**Best for:** Web development, full-stack development, scripting, cross-language work, and developers who want a customizable environment without a large IDE.

**Official pages:** [VS Code Documentation](https://code.visualstudio.com/docs) · [Core editor features](https://code.visualstudio.com/docs/editing/getting-started/overview) · [Code editing](https://code.visualstudio.com/features/code-editing)

### 3.2 Visual Studio

**What it is:** Microsoft's full IDE, primarily for Windows development, with extensive tooling for .NET, C++, web, desktop, cloud, and other workloads.

**Main capabilities**
- Workload-based installation so developers can select the language platforms and tools they need.
- Project and solution management, code editing, IntelliSense, navigation, templates, and refactoring.
- Integrated compilers/build tools, package management integration, and project configuration.
- Debugging with breakpoints, variable inspection, call stacks, watch windows, and diagnostics.
- Unit-test discovery, execution, debugging, and test results through Test Explorer and supported frameworks.
- Profiling and diagnostic tools for CPU, memory, performance, and application behavior.
- Git and other source-control integrations, pull-request workflows, and extensions.
- Publish/deployment support for supported application types and hosting targets.
- GitHub Copilot integration and other AI-assisted development features where enabled.

**Best for:** C#, .NET, Windows desktop, enterprise application development, and C++ projects that benefit from a full IDE.

**Official pages:** [What is Visual Studio?](https://learn.microsoft.com/en-us/visualstudio/get-started/visual-studio-ide) · [Visual Studio documentation](https://learn.microsoft.com/en-us/visualstudio/)

### 3.3 IntelliJ IDEA

**What it is:** JetBrains' IDE for Java, Kotlin, and JVM-oriented software development, extendable to other languages through plugins.

**Main capabilities**
- Context-aware completion, inspections, quick fixes, live templates, syntax analysis, and code navigation.
- Refactorings such as rename, extract method, change signature, move, and safe project-wide transformations.
- Debugger with breakpoints, stepping, variable inspection, watches, and expression evaluation.
- Test-framework integration and test execution from the IDE.
- Build-tool integrations, including common JVM build workflows; plugin ecosystem for additional technologies.
- Version-control tools for reviewing diffs, commits, branches, and merges.
- Database and SQL tools in the product configuration/edition that includes them.
- Profiling and diagnostic workflows, depending on the current edition and installed plugins.
- AI assistance and agent-based coding workflows where enabled.

**Best for:** Java/Kotlin backend services, JVM applications, and large codebases where deep code intelligence matters.

**Official pages:** [IntelliJ IDEA features](https://www.jetbrains.com/idea/features/) · [IDE overview](https://www.jetbrains.com/help/idea/discover-intellij-idea.html)

### 3.4 PyCharm

**What it is:** JetBrains' Python-focused IDE, with tools for Python applications, web development, data science, testing, and debugging.

**Main capabilities**
- Python-aware completion, type hints, inspections, quick documentation, auto-imports, and code navigation.
- Refactorings for renaming, extracting methods/constants, moving code, and reorganizing modules/packages.
- Visual debugger for local, remote, virtual-environment, and container-based workflows.
- Test runner integrations for common Python testing frameworks.
- Database and SQL browsing/querying tools in the supported edition.
- Python profiling and performance investigation tools.
- Support for web technologies such as JavaScript, TypeScript, HTML, CSS, and SQL to support full-stack Python work.
- Jupyter notebook and data-science workflows in supported configurations.
- Remote development, interpreters, virtual environments, and container workflows.
- JetBrains AI Assistant and Junie coding-agent capabilities where available.

**Best for:** Professional Python development, Django/FastAPI-style web work, automation, data projects, and debugging complex Python applications.

**Official pages:** [PyCharm features](https://www.jetbrains.com/pycharm/features/) · [Remote development overview](https://www.jetbrains.com/help/pycharm/remote-development-overview.html)

### 3.5 Android Studio

**What it is:** Google's official IDE for native Android app development, based on the IntelliJ platform.

**Main capabilities**
- Project templates and support for Kotlin, Java, Android APIs, Gradle, and native C/C++ through the NDK.
- Gradle-based build configuration and dependency management.
- Android Emulator for running and testing virtual device configurations.
- Layout Editor and tools for building, previewing, and inspecting app interfaces.
- Live Edit for supported Jetpack Compose workflows.
- Debugger, Logcat, device tools, and app inspection facilities.
- Profiler tools for CPU, memory, network, energy, and application performance analysis.
- Lint checks for compatibility, performance, usability, and code-quality issues.
- Unit, instrumented, and UI testing workflows; device and emulator support.
- App packaging, signing, build variants, APK/App Bundle inspection, and Play-related preparation.
- Git integration, sample code, plugins, and Google AI coding capabilities as supported by release/version.

**Best for:** Native Android apps, Kotlin/Java mobile development, emulator/device testing, and Android performance diagnostics.

**Official pages:** [Meet Android Studio](https://developer.android.com/studio/intro) · [Android Studio documentation](https://developer.android.com/studio)

### 3.6 Xcode

**What it is:** Apple's IDE and tool suite for developing software for iOS, iPadOS, macOS, watchOS, tvOS, and visionOS.

**Main capabilities**
- Swift and Objective-C editing, source navigation, code completion, and project/workspace management.
- SwiftUI previews and interface-design workflows.
- Build system, SDKs, compilers, signing, entitlements, and project configuration.
- iOS and other Apple-platform simulators plus support for running on paired physical devices.
- Debugger for breakpoints, variables, crashes, memory, and runtime behavior.
- Instruments for CPU, memory, disk, GPU, energy, and performance profiling.
- XCTest and related test workflows, test plans, and automation support.
- Git source control and Swift Package Manager integration.
- Accessibility Inspector, localization tools, asset management, and app-icon workflows.
- Xcode Cloud for hosted build and test automation; distribution through Apple's developer ecosystem.
- Coding intelligence/agent features available in the supported Xcode release.

**Best for:** Building, testing, profiling, and submitting Apple-platform applications. Xcode requires macOS.

**Official pages:** [Xcode documentation](https://developer.apple.com/documentation/xcode) · [Xcode product page](https://developer.apple.com/xcode/)

### 3.7 Eclipse IDE

**What it is:** An extensible open-source IDE platform, widely used for Java development and expanded through plugins for other languages and tools.

**Main capabilities**
- Java source editor, project navigation, content assist, code formatting, and refactoring through Java development tooling.
- Compiler/build integration and project configuration for supported languages.
- Debugger with breakpoints, stepping, variable inspection, and launch configurations.
- Test-framework and build-tool support through built-in facilities or plugins.
- Git support through EGit and other version-control integrations.
- Plugin marketplace/ecosystem for language support, frameworks, cloud tools, modeling, and productivity add-ons.
- Workspace/project organization and configurable perspectives/views.
- Extensibility for teams that need a customized IDE environment.

**Best for:** Java and enterprise development, especially where a team already depends on Eclipse plugins or tooling. Exact capabilities depend heavily on the Eclipse package and installed plugins.

**Official pages:** [Eclipse IDE](https://www.eclipse.org/ide/) · [Eclipse documentation](https://help.eclipse.org/)

### 3.8 Cursor

**What it is:** An AI-first code editor based on the VS Code ecosystem, designed around codebase-aware chat and coding agents.

**Main capabilities**
- AI-assisted code completion and inline editing.
- Agent mode for multi-step tasks such as exploring files, making changes, running terminal commands, and iterating on code.
- Ask/Plan/Debug-style workflows and conversation history, subject to current release and plan.
- Codebase indexing and context selection so the assistant can reason across project files.
- Rules, project instructions, ignore files, and reusable context to shape how the assistant works.
- Terminal integration, browser use, and tools for verifying changes.
- Background/cloud agents and self-hosted machine workflows where supported.
- MCP, skills, plugins, and integrations for connecting external tools and data.
- Code review/bug-finding features such as Bugbot where enabled.
- Compatibility with many VS Code extensions, themes, and settings, with migration tools.

**Best for:** Developers who want AI agents embedded directly in the editor and who are comfortable reviewing AI-generated code carefully.

**Official pages:** [Cursor Help Center](https://cursor.com/help) · [Cursor product site](https://cursor.com/)

### 3.9 Vim

**What it is:** A modal text editor used in terminals and graphical environments, popular for fast editing and remote/server workflows.

**Main capabilities**
- Modal editing: Normal, Insert, Visual, and Command-line modes separate navigation, selection, editing, and commands.
- Powerful keyboard-driven movement, selection, search, substitution, and text-object operations.
- Buffers, windows, tabs, registers, macros, marks, and command history for working with multiple files and repeatable edits.
- Syntax highlighting, indentation, folding, and filetype-aware behavior.
- Configurable mappings, options, Vimscript, and plugin ecosystem.
- Built-in help and extensive documentation.
- Terminal use over SSH and low-resource operation on remote servers.

**Best for:** Experienced keyboard-driven editing, quick changes on servers, and developers who value a highly configurable terminal editor. Vim has a learning curve and is not a full IDE by default.

**Official pages:** [Vim documentation](https://www.vim.org/docs.php) · [Vim help](https://vimhelp.org/)

---

## 4. AI coding assistants and agents

AI coding tools can suggest code, answer questions, edit files, run commands, and perform multi-step tasks. Their permissions and reliability differ. A generated change still needs human review, tests, and security checks.

### 4.1 GitHub Copilot

**What it is:** An AI coding assistant integrated with GitHub and supported IDEs.

**Main capabilities**
- Inline code suggestions and completion while typing.
- Chat for explanations, code generation, debugging, and questions about a codebase.
- Agent mode to plan and execute coding tasks using available editor tools.
- Coding agents that can work on assigned issues and create proposed changes/pull requests in supported workflows.
- Code review assistance for proposed changes and pull requests, where available.
- Context from repositories, files, issues, pull requests, and development workflows where permissions/integrations allow.
- Custom instructions, prompt files, reusable agents, and extensions for tailored workflows.
- Support in multiple IDEs and command-line workflows, depending on plan and product version.
- Organization-level policies, privacy controls, and usage management on eligible business/enterprise plans.

**Best for:** Inline help, code explanations, repository-aware assistance, and GitHub-centered workflows.

**Official pages:** [About GitHub Copilot](https://docs.github.com/en/copilot/get-started/about-github-copilot) · [Copilot documentation](https://docs.github.com/en/copilot)

### 4.2 Claude Code

**What it is:** An agentic coding tool that can work in a terminal, IDE, desktop, or supported cloud session.

**Main capabilities**
- Reads and searches a codebase, creates/edits files, reorganizes code, and explains project structure.
- Executes shell commands, build tools, Git operations, and tests when allowed.
- Uses an iterative loop: gather context, make changes, run tools, inspect results, and refine.
- Project instructions through `CLAUDE.md` and output-style configuration.
- Reusable Skills for domain knowledge, repeatable workflows, and commands.
- Subagents for isolated subtasks such as code investigation, test runs, or reviews.
- Hooks that run scripts, HTTP requests, prompts, or tool calls at lifecycle events.
- MCP connections to external services, databases, ticketing tools, and internal systems.
- Code intelligence integration for symbol navigation and live diagnostics where supported.
- Plugins/marketplaces, dynamic workflows, cross-session messaging, and other extension features.
- Permission controls and reviewable tool activity to help govern what the agent can do.

**Best for:** Multi-file coding tasks, codebase investigation, debugging, automation, and engineering work that benefits from terminal access.

**Official pages:** [How Claude Code works](https://code.claude.com/docs/en/how-claude-code-works) · [Features and extensions](https://code.claude.com/docs/en/features-overview) · [Hooks reference](https://code.claude.com/docs/en/hooks)

### 4.3 OpenAI Codex

**What it is:** OpenAI's coding agent available through supported cloud, CLI, and IDE workflows.

**Main capabilities**
- Explores repositories and explains unfamiliar code.
- Plans and implements bug fixes, features, refactors, and other software tasks.
- Edits files and runs the project's available build, test, and development tools in the selected environment.
- Cloud tasks can run in reusable repository environments and continue independently of the local laptop session.
- Parallel/multi-agent workflows for splitting larger tasks into focused pieces.
- Browser and computer tools for checking user-facing behavior in supported workflows.
- Pull-request review and code-review workflows that surface findings for a developer to inspect.
- CLI for local repository work, scripting, and CI-oriented execution (`codex exec`).
- IDE extension for using open files and selected code as context and reviewing diffs beside the editor.
- Skills and plugins/MCP connections for repeatable instructions and external tools.
- Permission/sandbox controls and Git checkpoints to keep work reviewable and reversible.

**Best for:** Delegating bounded implementation or review tasks while retaining control of the code changes. Product surfaces and availability depend on account and plan.

**Official pages:** [Codex product](https://openai.com/codex/) · [Codex CLI documentation](https://learn.chatgpt.com/docs/cli) · [Codex IDE extension](https://learn.chatgpt.com/docs/codex/ide)

---

## 5. Version control, code hosting, and Git clients

### 5.1 Git

**What it is:** A distributed version-control system. Git records project history locally and lets developers coordinate changes through branches and remotes.

**Main capabilities**
- Create repositories, clone existing repositories, and configure identity and remotes.
- Track file changes using the working tree, staging area/index, and commits.
- Inspect history with logs, diffs, blame, show, and comparison commands.
- Create, switch, rename, merge, and delete branches.
- Rebase or merge branches to integrate work; resolve conflicts with merge tools.
- Share changes through fetch, pull, push, and remote management.
- Use tags for versions and releases; stash unfinished changes temporarily.
- Use hooks to run scripts at selected Git events.
- Use submodules for nested repositories and worktrees for multiple working directories attached to one repository.
- Use signed commits/tags and credential helpers where configured.

**Best for:** Recording code history, parallel feature development, code review workflows, and safe collaboration. Git itself does not provide a hosted website, issue tracker, or pull-request UI; platforms such as GitHub and GitLab add those services.

**Official pages:** [Git reference](https://git-scm.com/docs) · [Pro Git book](https://git-scm.com/book/en/v2)

### 5.2 GitLab

**What it is:** A DevSecOps platform that combines source-code management, planning, CI/CD, security, and delivery workflows.

**Main capabilities**
- Git repositories, branches, commits, merge requests, code review, and approvals.
- Issues, milestones, epics/roadmaps, boards, labels, and planning workflows (features vary by tier/version).
- CI/CD pipelines defined as code, runners, build jobs, environments, artifacts, and deployment workflows.
- Container and package registries for storing build outputs and dependencies.
- Security scanning and compliance capabilities, including dependency, secret, container, and code security features subject to edition/tier.
- Release management, environments, deployments, and operations visibility.
- Wikis, snippets, discussions, and project documentation.
- APIs, webhooks, integrations, and self-managed or hosted deployment choices.
- GitLab Duo AI capabilities and agentic workflows where licensed and enabled.

**Best for:** Organizations seeking a more consolidated Git, planning, pipeline, and security platform, especially where self-managed installation is important.

**Official pages:** [GitLab platform](https://about.gitlab.com/platform/) · [GitLab documentation](https://docs.gitlab.com/)

### 5.3 GitHub Desktop

**What it is:** A desktop graphical client that makes common Git and GitHub operations easier without relying entirely on terminal commands.

**Main capabilities**
- Add, clone, and switch between repositories.
- View changed files and line-by-line diffs.
- Stage selected files or changes, write commit messages, and create commits.
- Create, switch, publish, and manage branches.
- Fetch, pull, and push remote changes.
- Resolve some merge conflicts using configured external tools.
- View commit history and compare branches.
- Open repositories on GitHub and integrate with GitHub's pull-request workflow.
- Support for custom external editors and shell/terminal launch.

**Best for:** Developers who want visual Git operations for everyday branching, committing, and syncing.

**Official pages:** [About GitHub Desktop](https://docs.github.com/en/desktop/overview/about-github-desktop) · [GitHub Desktop documentation](https://docs.github.com/en/desktop)

### 5.4 GitKraken Client

**What it is:** A visual Git client for understanding and managing repository history and collaborating with hosted Git platforms.

**Main capabilities**
- Visual commit graph showing branches, merges, and history.
- Stage, commit, amend, cherry-pick, stash, reset, revert, merge, and rebase through a graphical interface.
- Branch creation, switching, comparison, and management.
- Merge-conflict tools and visual diff review.
- Remote repository management and integrations with hosting providers such as GitHub and GitLab.
- Pull-request/merge-request visibility and workflow integrations where supported.
- Workspaces and multi-repository workflows in supported editions.
- Git-flow and other branching-workflow support.

**Best for:** Developers who prefer to understand Git history visually and manage complex branches or conflicts using a GUI.

**Official pages:** [GitKraken Client](https://www.gitkraken.com/git-client) · [GitKraken Client documentation](https://help.gitkraken.com/gitkraken-client/)

### 5.5 Sourcetree

**What it is:** Atlassian's free graphical Git client for Windows and macOS.

**Main capabilities**
- Visualize commits, branches, merges, and repository history.
- Clone and manage local and remote repositories.
- Stage or discard whole files, hunks, or individual lines.
- Commit, push, pull, fetch, merge, stash, and cherry-pick.
- Interactive rebase and local commit search.
- Git LFS support for large files.
- Git-flow workflow support and submodule management.
- Review diffs and changesets through a graphical interface.
- Work with Git and Mercurial repositories.

**Best for:** A visual Git workflow for developers who work with Bitbucket or other Git remotes and want to avoid doing every operation at the command line.

**Official pages:** [Sourcetree](https://www.atlassian.com/software/sourcetree)

---

## 6. API development, inspection, and connectivity

### 6.1 Postman

**What it is:** An API engineering platform for designing, sending, testing, documenting, mocking, monitoring, and governing APIs.

**Main capabilities**
- API client for HTTP, GraphQL, gRPC, WebSocket, MQTT, and supported protocols.
- Request construction with methods, headers, query parameters, body formats, authentication, certificates, and variables.
- Collections and folders to organize requests into reusable workflows.
- Environments and variables for switching between local, test, staging, and production values.
- Pre-request and post-response JavaScript scripts and assertions.
- Collection Runner and CLI workflows for running request/test collections.
- API design and specification workflows, including OpenAPI-based collaboration.
- Mock servers to simulate an API before its backend is ready.
- API documentation and publication/sharing through API Network capabilities.
- Monitors for scheduled checks of API availability and behavior.
- Performance testing, governance rules, security reports, and integrations depending on product plan.
- Git integrations, CI integrations, Postman CLI, MCP server, and AI/agent skills for API context and automation.

**Best for:** Building and validating backend APIs, sharing request collections across a team, mocking dependencies, and automating API tests.

**Official pages:** [Postman platform](https://www.postman.com/product/) · [API client](https://www.postman.com/product/api-client/) · [Postman documentation](https://learning.postman.com/docs/)

### 6.2 Insomnia

**What it is:** An API client and API development workspace from Kong.

**Main capabilities**
- Send HTTP requests and work with gRPC, GraphQL, and WebSocket APIs.
- Organize requests into API Collections with folders, environments, and optional API specifications.
- Configure authentication, headers, scripts, and shared request settings.
- Run groups of requests using the Collection Runner.
- Create, edit, and preview OpenAPI specifications alongside requests.
- Write scripts to modify outgoing requests or validate incoming responses.
- Use environments and variables for local, test, and production configurations.
- Collaborate through supported Git synchronization, cloud/team features, and workspace workflows.
- Import/export API definitions and request collections in supported formats.

**Best for:** API design and manual testing, particularly for developers who want request collections and OpenAPI specifications in one workspace.

**Official pages:** [Insomnia documentation](https://developer.konghq.com/insomnia/) · [API Collections](https://developer.konghq.com/insomnia/collections/)

### 6.3 Bruno

**What it is:** An offline-first, Git-friendly API client that stores collections as readable files.

**Main capabilities**
- Organize API calls into collections and folders saved locally with the project.
- Work without requiring a cloud account for the core local workflow.
- Store requests in plain-text/YAML-based files so Git can track diffs and branches.
- Send REST, GraphQL, gRPC, and WebSocket requests.
- Configure environments, variables, secrets, and external secrets in supported configurations.
- Add JavaScript pre-request and post-response scripts.
- Create assertions and automated API tests.
- Run collections with the Bruno CLI, generate reports, and integrate with CI/CD.
- Import Postman collections and migrate existing API workflows.
- Collaborate by committing API request collections to the same Git repository as application code.

**Best for:** Teams that want API tests stored alongside code and reviewed like normal source files, or developers who prefer a local/offline-first API client.

**Official pages:** [Bruno product](https://www.usebruno.com/product/api-client) · [Bruno documentation](https://docs.usebruno.com/introduction/getting-started)

### 6.4 Swagger UI

**What it is:** An interactive user interface that renders an OpenAPI description into human-readable API documentation.

**Main capabilities**
- Display API paths, operations, request parameters, schemas, response formats, and authentication information from an OpenAPI definition.
- Group endpoints into navigable sections and operation summaries.
- Expand operations to inspect parameters and response structures.
- Use “Try it out” to send requests to an API when the UI and API configuration permit it.
- Display example values, models, and response codes.
- Embed in a web application or serve from a local development environment.
- Configure authorization and server URLs through the OpenAPI document and UI configuration.

**Important distinction:** Swagger UI is one tool in the Swagger/OpenAPI ecosystem. The OpenAPI Specification is the API-description format; Swagger Editor and Swagger Codegen/OpenAPI Generator are separate tools/products.

**Best for:** Interactive API documentation for backend developers, frontend developers, testers, and API consumers.

**Official pages:** [Swagger UI](https://swagger.io/tools/swagger-ui/) · [OpenAPI overview](https://swagger.io/docs/specification/v3_0/about/)

### 6.5 ngrok

**What it is:** Developer infrastructure that creates secure public connectivity to applications and services running locally, in private networks, or in the cloud.

**Main capabilities**
- Create secure tunnels that expose a local development server through a public URL.
- Receive and inspect webhook requests against a local application; replay traffic during debugging.
- Create/manage HTTP(S), TCP, and TLS endpoints and custom domains, subject to plan.
- Apply traffic policies for routing, authentication, rate limiting, filtering, and request handling.
- Inspect and observe traffic, including request/response details and exported logs.
- Configure identity-aware access controls, IP policies, OAuth/OIDC, and mutual TLS where supported.
- Connect services across private networks without opening inbound ports in the same way as traditional direct exposure.
- Integrate with Kubernetes through operators and gateway resources.
- Use AI Gateway capabilities to route and manage traffic to supported hosted or local LLM providers.
- Manage secrets and credentials through supported vault features.

**Best for:** Testing webhooks, sharing a local preview with a teammate/client, remote demos, API gateway use cases, and controlled connectivity to private services. A public tunnel should be secured; do not expose an unauthenticated admin panel or sensitive service.

**Official pages:** [What is ngrok?](https://ngrok.com/docs/about) · [Gateway overview](https://ngrok.com/docs/gateway/overview) · [API Gateway](https://ngrok.com/docs/gateway/api-gateway/overview)

---

## 7. Database and backend administration

### 7.1 DBeaver

**What it is:** A multi-database desktop client for developers and database administrators.

**Main capabilities**
- Connect to a wide range of relational and NoSQL databases through drivers.
- Browse database metadata such as tables, views, columns, indexes, procedures, triggers, users, and roles.
- Write and execute SQL in an editor with syntax highlighting and database-aware assistance.
- Use a visual query builder to create joins, filters, and sort operations without writing all SQL manually.
- View and edit table data in a grid.
- Import/export data to formats such as CSV, JSON, XML, HTML, XLS/XLSX, or another database, depending on driver/edition.
- Generate and inspect ER diagrams for tables and schemas.
- Search data and metadata across selected tables/views.
- Compare database objects or schemas and generate synchronization/DDL scripts.
- Save and schedule data-transfer tasks in supported editions.

**Best for:** Developers who work across PostgreSQL, MySQL, SQL Server, SQLite, Oracle, and other database types and want one desktop client.

**Official pages:** [DBeaver features](https://dbeaver.com/features/) · [DBeaver documentation](https://dbeaver.com/docs/dbeaver/)

### 7.2 pgAdmin

**What it is:** The official open-source graphical administration and development tool for PostgreSQL.

**Main capabilities**
- Connect to PostgreSQL servers and manage multiple server registrations.
- Create, view, edit, and maintain common database objects through a graphical interface.
- Use the SQL Query Tool with syntax highlighting, completion, history, and result grids.
- Inspect query plans with graphical EXPLAIN support.
- Use the ERD tool to design and document database structures.
- Compare schemas and manage schema differences.
- Use the Grant Wizard for access-control/privilege changes.
- Manage routine maintenance and common administration tasks.
- Debug supported procedural-language functions.
- Run in desktop mode or as a web/server application for multi-user access.

**Best for:** PostgreSQL-focused database administration, query work, schema inspection, and development.

**Official pages:** [pgAdmin features](https://www.pgadmin.org/features/) · [pgAdmin documentation](https://www.pgadmin.org/docs/)

### 7.3 MySQL Workbench

**What it is:** A visual development, administration, modeling, and analysis environment for MySQL.

**Main capabilities**
- SQL editor and SQL notebook workflows for writing, executing, and documenting queries.
- Autocomplete, formatting, result editing, and execution controls.
- Database modeling and schema design with graphical diagrams.
- Forward/reverse engineering between visual models and live schemas.
- Table and object editing for columns, indexes, triggers, routines, views, and privileges.
- Server administration, user/grant management, status/configuration inspection, and connection monitoring.
- Backup and recovery workflows, with some enterprise capabilities tied to licensing and integrations.
- Performance reports and visual query-plan analysis to investigate slow statements, memory use, waits, and table sizes.
- Data migration from supported database systems and versions.
- GUI plugin extensions for additional panels and workflows.

**Best for:** Developers and DBAs working specifically with MySQL. Check the current product/release documentation because the MySQL Workbench product has undergone major changes across generations.

**Official pages:** [MySQL Workbench features](https://www.mysql.com/products/workbench/features.html) · [Workbench manual](https://dev.mysql.com/doc/workbench/en/)

### 7.4 TablePlus

**What it is:** A native database management client that supports many database engines.

**Main capabilities**
- Create and manage connections to supported databases, including PostgreSQL, MySQL/MariaDB, SQL Server, SQLite, Redis, MongoDB, Snowflake, BigQuery, and others listed in the current documentation.
- Browse databases, schemas, tables, indexes, and other database objects.
- View and edit table records in a grid.
- Write and execute SQL queries and inspect results.
- Import and export data in supported formats.
- Work with multiple database connections and tabs in one workspace.
- Use a native desktop interface on supported operating systems, with mobile availability depending on product.

**Best for:** A polished GUI for routine database browsing, query execution, and record editing across several different database systems. Confirm engine and platform support before adopting it.

**Official pages:** [TablePlus documentation](https://tableplus.com/docs/overview) · [TablePlus website](https://tableplus.com/)

### 7.5 Redis Insight

**What it is:** A graphical and CLI client for creating, managing, visualizing, and analyzing Redis databases.

**Main capabilities**
- Discover and connect to local, cloud, cluster, and other supported Redis deployments.
- Browse, filter, inspect, and edit Redis key/value structures.
- CRUD support for common data structures such as strings, hashes, lists, sets, sorted sets, streams, JSON, and vector-related structures where supported.
- Display values using readable formatters for formats such as JSON, MessagePack, HEX, ASCII, and Unicode.
- Group keys by namespace and inspect key metadata.
- Use an embedded Redis CLI with command autocomplete and visualization support.
- Profile commands in real time and inspect slow logs.
- Analyze database performance and memory usage.
- Use Redis Copilot/AI assistance for learning and data exploration where enabled.
- Deploy through desktop, Docker, Kubernetes, or supported cloud environments.

**Best for:** Inspecting Redis keys, troubleshooting performance, testing commands, and understanding memory/data-structure usage.

**Official pages:** [Redis Insight documentation](https://redis.io/docs/latest/integrate/redisinsight/) · [Developer tools overview](https://redis.io/docs/latest/develop/tools/insight/)

### 7.6 Supabase Studio

**What it is:** The dashboard interface for managing a Supabase project and its backend services. It is part of the Supabase platform rather than a standalone database client.

**Main capabilities**
- Table Editor for creating, browsing, editing, and managing PostgreSQL tables and relationships.
- SQL Editor for running SQL queries, saving queries, and working directly with the database.
- Database schema, roles, extensions, policies, and database configuration management.
- Authentication user management and configuration for supported login providers and settings.
- Storage bucket and object management, including access policies.
- Edge Functions deployment, logs, secrets, and function management.
- Realtime configuration and observability for supported database change streams.
- Logs and monitoring for database, API, authentication, storage, and functions.
- Database backups, migrations, branching and local development workflows depending on plan/product state.
- Advisors and diagnostics for database/security/performance configuration.
- Project settings, API keys, service URLs, organization membership, and environment management.

**Best for:** Managing a Supabase-backed application in one dashboard: Postgres, authentication, storage, edge functions, realtime, logs, and project settings. Be careful with service-role keys and production permissions.

**Official pages:** [Supabase documentation](https://supabase.com/docs) · [Platform guides](https://supabase.com/docs/guides/platform) · [Dashboard overview](https://supabase.com/dashboard)

---

## 8. Packages, registries, AI models, and reusable components

Package registries host reusable libraries and tools. They do not all host the same artifact type: npm is mainly JavaScript packages, PyPI Python distributions, Maven Central Java/JVM artifacts, NuGet .NET packages, Docker Hub container images, and Hugging Face models/datasets/apps.

### 8.1 npm

**What it is:** A JavaScript package registry and package-management tool made up of a website, command-line interface, and registry.

**Main capabilities**
- Search and discover public JavaScript packages and tools.
- Install, update, remove, and manage project dependencies.
- Record dependency versions and reproducible dependency trees through lockfiles.
- Define project metadata and scripts in `package.json`.
- Run scripts for development, building, testing, formatting, and deployment.
- Execute package binaries without global installation using `npx`/related npm execution workflows.
- Publish packages and manage versions, tags, access, and package metadata.
- Manage public/private packages, organizations, teams, and access controls.
- Use workspaces to manage multiple packages within a monorepo-style project.
- Audit dependency vulnerabilities and configure package provenance/trusted publishing features where supported.

**Best for:** Installing and publishing JavaScript/TypeScript ecosystem dependencies and running project scripts.

**Official pages:** [About npm](https://docs.npmjs.com/about-npm/) · [npm documentation](https://docs.npmjs.com/)

### 8.2 PyPI

**What it is:** The Python Package Index, the public package repository used by Python developers and package tools such as pip.

**Main capabilities**
- Search and browse published Python packages and their versions.
- View package metadata, descriptions, classifiers, dependencies, release history, and project links.
- Download source distributions and wheels for installation.
- Upload and publish Python distributions using supported publishing workflows.
- Manage project ownership, maintainers, and account settings.
- Support API tokens and trusted publishing through supported identity providers/workflows.
- Provide package metadata and download distribution files through the package index APIs.
- Support project security and publishing controls as described in the current PyPI documentation.

**Best for:** Finding, installing, and distributing Python libraries and command-line tools. Check package maintenance, provenance, dependencies, licenses, and security before installing.

**Official pages:** [PyPI](https://pypi.org/) · [PyPI Help](https://pypi.org/help/) · [Packaging User Guide](https://packaging.python.org/en/latest/)

### 8.3 Maven Central

**What it is:** The major public repository for Java and JVM ecosystem libraries and artifacts. Publishing is managed through Sonatype's Central Portal.

**Main capabilities**
- Search published Java/JVM artifacts by group, artifact, version, name, or other metadata.
- Download dependency artifacts and metadata for use with Maven, Gradle, and compatible build tools.
- Publish release artifacts through the Central Portal and supported publishing plugins/workflows.
- Manage namespaces, deployment projects, credentials, signing, and publishing validations.
- Distribute versioned JARs, POM metadata, source/Javadoc artifacts, and other supported formats.
- Provide repository metadata used by build tools to resolve transitive dependencies.

**Best for:** Finding and consuming Java libraries or publishing reusable Java/JVM components. Understand namespace ownership and publication requirements before releasing artifacts.

**Official pages:** [Maven Central](https://central.sonatype.com/) · [Central Portal documentation](https://central.sonatype.org/) · [Maven repository search](https://search.maven.org/)

### 8.4 NuGet

**What it is:** The package manager and package ecosystem for .NET.

**Main capabilities**
- Search and browse .NET libraries, tools, and package versions on NuGet.org.
- Consume packages through `dotnet`, NuGet CLI, Visual Studio, and Package Manager Console workflows.
- Add package references to projects and restore dependencies during builds.
- Create packages from .NET projects and configure package metadata and target frameworks.
- Publish packages to NuGet.org or private package feeds.
- Manage package versions, API keys, organizations, and package ownership.
- Use package sources/configuration files and package-source mapping.
- Inspect package dependencies and security advisories through supported ecosystem tooling.

**Best for:** Reusing and publishing .NET libraries and tools.

**Official pages:** [NuGet documentation](https://learn.microsoft.com/en-us/nuget/) · [NuGet.org](https://www.nuget.org/)

### 8.5 Docker Hub

**What it is:** A registry for storing, discovering, managing, and sharing container images and related artifacts.

**Main capabilities**
- Search public repositories and official/vendor images for operating systems, databases, frameworks, and applications.
- Create public and private repositories and organize them under personal or organization accounts.
- Push, pull, tag, and manage image versions.
- Add repository descriptions, documentation, categories, collaborators, teams, and role-based permissions.
- Connect repositories to GitHub or Bitbucket for automated builds where supported.
- Configure webhooks for repository events such as image pushes and updates.
- Use trusted content and official/verified publisher images to improve supply-chain confidence.
- Review security metadata and Docker Scout image findings where available.
- Use the Docker Hub API and supported CLI/MCP integrations.

**Best for:** Finding base images and distributing container images to development, CI, and production systems.

**Official pages:** [Docker Hub documentation](https://docs.docker.com/docker-hub/) · [Repositories](https://docs.docker.com/docker-hub/repos)

### 8.6 Hugging Face Hub

**What it is:** A collaborative platform for hosting and discovering AI models, datasets, and interactive ML applications.

**Main capabilities**
- Search and download models for language, vision, audio, multimodal, and other machine-learning tasks.
- Host and version model repositories with Git-based commits, branches, tags, diffs, and large-file storage support.
- Discover, upload, and document datasets with dataset cards and browser-based inspection tools.
- Use dataset libraries and streaming to access large datasets programmatically.
- Build and host interactive demos/apps using Spaces, including common Gradio/Streamlit and custom web-app workflows.
- Deploy models through hosted inference providers or dedicated managed inference endpoints where available.
- Use libraries such as Transformers, Diffusers, Datasets, Tokenizers, Transformers.js, Sentence Transformers, and related ML tooling.
- Collaborate through organizations, private repositories, discussions, collections, and access controls.
- Evaluate models and compare task results through supported evaluation resources/tools.

**Best for:** Finding pretrained models and datasets, experimenting with ML, publishing demos, and collaborating on open or private AI projects.

**Official pages:** [Hugging Face Hub documentation](https://huggingface.co/docs/hub/index) · [Hugging Face documentation](https://huggingface.co/docs)

---

## 9. Containers, orchestration, CI/CD, and infrastructure

### 9.1 Docker Desktop

**What it is:** A desktop application that provides a local environment for building, running, and managing containers and related development tools.

**Main capabilities**
- Install and manage Docker Engine and the Docker command-line tools on supported systems.
- Build, run, stop, inspect, and remove containers and images.
- Manage volumes, networks, logs, resource settings, and container lifecycle.
- Use Docker Compose to define and run multi-container applications from YAML files.
- Build images using Docker Build/BuildKit workflows.
- Integrate with Docker Hub and container registries to pull and push images.
- Provide a graphical dashboard for containers, images, volumes, and related resources.
- Support Kubernetes integration in supported Desktop configurations.
- Use extensions and security tooling such as Docker Scout, subject to current availability and licensing.
- On Windows, integrate with WSL 2 and allow Linux/Windows container workflows where supported.
- Support bind mounts and volume mounts for source code and application data.

**Best for:** Running a reproducible development stack locally without installing each service directly on the host operating system.

**Official pages:** [Docker Desktop documentation](https://docs.docker.com/desktop/) · [Docker application development](https://docs.docker.com/c/dev/) · [Docker Compose](https://docs.docker.com/compose/)

### 9.2 Kubernetes

**What it is:** An open-source platform for orchestrating containerized applications across a cluster of machines.

**Main capabilities**
- Schedule containers into Pods and manage workloads using Deployments, StatefulSets, DaemonSets, Jobs, and CronJobs.
- Expose services and provide service discovery, DNS, and load balancing.
- Perform controlled rollouts, rollbacks, and declarative desired-state management.
- Scale workloads manually or automatically based on available metrics and configuration.
- Restart failed containers and replace unhealthy instances through self-healing behavior.
- Manage application configuration and sensitive information with ConfigMaps and Secrets.
- Attach persistent storage and coordinate volumes through storage abstractions.
- Configure network access with Services, Ingress, Gateway APIs, and network policies.
- Apply access controls, service accounts, policies, and other security controls.
- Support resource requests/limits, scheduling rules, affinity, taints, tolerations, and quotas.
- Extend the cluster with controllers, operators, custom resources, and a broad ecosystem.

**Best for:** Operating containerized systems across multiple servers, especially when automated deployment, scaling, resilience, and service discovery are required. Kubernetes is usually unnecessary for a small single-server app.

**Official pages:** [Kubernetes concepts](https://kubernetes.io/docs/concepts/) · [Overview and capabilities](https://kubernetes.io/docs/concepts/overview/)

### 9.3 Jenkins

**What it is:** An open-source automation server commonly used to build, test, and deploy software.

**Main capabilities**
- Define automated build/test/deploy workflows through Pipeline as Code, commonly using a `Jenkinsfile`.
- Trigger jobs from repository changes, webhooks, schedules, or manual actions.
- Run jobs on distributed agents/nodes rather than only the controller machine.
- Use plugins to integrate source-control platforms, build systems, test tools, cloud providers, notifications, and deployment targets.
- Manage credentials and secrets for pipeline jobs.
- Archive build artifacts, publish test results, and retain build logs.
- Create multibranch pipelines that discover branches and pull requests.
- Use scripted or declarative pipeline syntax and reusable shared libraries.
- Configure permissions, folders, agents, and administrative controls.

**Best for:** Teams that need a flexible, self-hosted automation server and can maintain its plugins, agents, upgrades, and security configuration.

**Official pages:** [Jenkins documentation](https://www.jenkins.io/doc/) · [Pipeline documentation](https://www.jenkins.io/doc/book/pipeline/)

### 9.4 GitHub Actions

**What it is:** GitHub's event-driven automation and CI/CD platform.

**Main capabilities**
- Define workflows as YAML files inside a repository.
- Trigger jobs from pushes, pull requests, releases, issues, schedules, manual dispatch, and many other events.
- Run jobs on GitHub-hosted Linux, Windows, and macOS runners or on self-hosted runners.
- Execute shell commands or reusable Actions inside workflow steps.
- Run jobs sequentially or in parallel and configure matrix builds across runtime/OS versions.
- Store and retrieve build artifacts and cache dependencies.
- Use repository, environment, and organization secrets and variables.
- Apply protected environments, approvals, concurrency controls, and permissions.
- Reuse workflows/actions and publish custom actions.
- Automate tests, linting, security checks, releases, package publishing, and deployment.

**Best for:** Automatically validating pull requests and deploying code when changes are merged or released.

**Official pages:** [Understanding GitHub Actions](https://docs.github.com/en/actions/get-started/understand-github-actions) · [GitHub Actions documentation](https://docs.github.com/en/actions)

### 9.5 Terraform

**What it is:** An infrastructure-as-code tool for defining, provisioning, and managing cloud and on-premises infrastructure.

**Main capabilities**
- Describe infrastructure in declarative configuration files.
- Use providers to communicate with cloud platforms and other services through APIs.
- Reuse infrastructure definitions through modules and input/output variables.
- Generate execution plans to preview proposed changes before applying them.
- Track managed resources in state and coordinate shared state through supported backends.
- Import existing resources into Terraform-managed configuration/state.
- Manage separate environments using workspaces and/or separate state/configuration strategies.
- Use data sources, expressions, functions, dependencies, and resource lifecycle settings.
- Integrate with version control and CI/CD for reviewable infrastructure changes.
- Apply policy, validation, and collaboration workflows with supported Terraform editions/platforms.

**Best for:** Repeatable provisioning of servers, networks, cloud services, DNS, and other infrastructure. Protect state files and credentials: they can contain sensitive data.

**Official pages:** [What is Terraform?](https://developer.hashicorp.com/terraform/intro) · [Terraform documentation](https://developer.hashicorp.com/terraform/docs)

---

## 10. Testing, debugging, observability, and code quality

### 10.1 Chrome DevTools

**What it is:** A set of browser-based tools built into Chromium-based developer workflows for inspecting and debugging websites and web applications.

**Main capabilities**
- Elements: inspect and edit the DOM and CSS live.
- Console: view logs/errors and execute JavaScript in the page context.
- Sources: inspect source files, set breakpoints, step through code, and debug scripts.
- Network: inspect requests, headers, payloads, responses, timing, caching, and network failures.
- Performance: record and analyze loading, runtime, rendering, and interaction performance.
- Memory: investigate heap usage, allocations, and memory leaks.
- Application: inspect storage, cookies, service workers, manifests, cache, and web app data.
- Lighthouse and performance insights through related DevTools workflows.
- Recorder: capture and replay user flows and inspect interaction timing.
- Rendering, animations, sensors, media, autofill, WebAuthn, and privacy/security inspection.
- Device emulation, responsive viewport testing, and local workspace integration.

**Best for:** Diagnosing frontend bugs, API/network problems, layout issues, browser storage behavior, and performance bottlenecks.

**Official pages:** [Chrome DevTools documentation](https://developer.chrome.com/docs/devtools) · [DevTools overview](https://developer.chrome.com/docs/devtools/overview)

### 10.2 Sentry

**What it is:** An application monitoring and error-tracking platform for finding and diagnosing failures in production and development.

**Main capabilities**
- Capture and group exceptions and application errors from supported frameworks and languages.
- Track issues, regressions, events, releases, commits, and suspect changes.
- Collect logs, traces, metrics, and distributed-tracing context.
- Follow requests across frontend and backend services.
- Use session replay to inspect a reproduction of user interactions, with privacy controls and data scrubbing.
- Profile application performance and identify slow functions or resource use where supported.
- Monitor cron jobs, scheduled tasks, and endpoint uptime in supported products.
- Configure alerts, issue ownership, triage rules, and integrations with tools such as Slack and Jira.
- Use dashboards and queries to explore application behavior.
- Use AI-assisted root-cause analysis/fix suggestions such as Seer where available.
- Support many platforms and frameworks through SDKs and integrations.

**Best for:** Understanding errors and performance problems after an application has been deployed, especially when logs alone do not show the full user/request context.

**Official pages:** [Sentry product](https://sentry.io/) · [Sentry documentation](https://docs.sentry.io/) · [What is Sentry?](https://www.sentry.help/en/articles/13964374-what-is-sentry)

### 10.3 Jest

**What it is:** A JavaScript testing framework commonly used for unit and component tests.

**Main capabilities**
- Test runner and assertion APIs for checking expected behavior.
- Mock functions, modules, timers, and other dependencies to isolate units under test.
- Snapshot testing to detect unexpected output changes, often used for UI components.
- Code coverage reports to identify untested code paths.
- Asynchronous test support for promises, callbacks, and async functions.
- Setup/teardown hooks and lifecycle configuration.
- Watch mode for rerunning relevant tests during development.
- Test filtering, configuration, reporters, parallel execution, and CI integration.
- Mock timers, fake clocks, and module mocking where supported.

**Best for:** Unit testing JavaScript/TypeScript code and testing React/UI component output in projects configured for Jest.

**Official pages:** [Jest documentation](https://jestjs.io/docs/getting-started) · [Snapshot testing](https://jestjs.io/docs/snapshot-testing)

### 10.4 Playwright

**What it is:** A browser automation and end-to-end testing framework for modern web applications.

**Main capabilities**
- Automate Chromium, Firefox, and WebKit browsers.
- Run tests on Windows, macOS, and Linux, locally or in CI.
- Use browser contexts for isolated test sessions and parallel workers for speed.
- Write tests with a built-in runner, fixtures, assertions, hooks, and configuration.
- Use auto-waiting and actionability checks to reduce timing-related/flaky tests.
- Select elements using role, text, label, test ID, and other locators.
- Test desktop browsers and emulate mobile devices, viewports, geolocation, permissions, and other device settings.
- Capture screenshots, videos, and traces for debugging failures.
- Generate HTML and other reports and integrate with CI systems.
- Use code generation and inspector tools to help create test scripts.

**Best for:** Automated browser testing, critical user journeys, regression testing, and cross-browser validation.

**Official pages:** [Playwright introduction](https://playwright.dev/docs/intro) · [Writing tests](https://playwright.dev/docs/writing-tests) · [Parallelism](https://playwright.dev/docs/test-parallel)

### 10.5 SonarQube

**What it is:** A code-quality and security-analysis platform that inspects source code and reports issues during development and CI.

**Main capabilities**
- Static analysis across many programming languages, frameworks, and infrastructure-as-code formats.
- Detect bugs, reliability issues, code smells, maintainability problems, and security vulnerabilities.
- Analyze pull requests/merge requests and show new-code findings before changes are merged.
- Apply Quality Profiles (rules) and Quality Gates (pass/fail thresholds) to projects.
- Track technical debt, duplication, coverage, complexity, and maintainability metrics where integrations provide the data.
- Scan dependencies and analyze security-related issues through supported products/integrations.
- Integrate with CI pipelines and source-control platforms.
- Run on a self-managed SonarQube Server or use SonarQube Cloud; capabilities and limits differ by product, edition, and plan.

**Best for:** Enforcing consistent code-quality standards and catching maintainability/security problems before code ships. It complements, rather than replaces, human code review and dedicated penetration testing.

**Official pages:** [SonarQube Server documentation](https://docs.sonarsource.com/sonarqube-server) · [SonarQube](https://www.sonarsource.com/products/sonarqube/)

---

## 11. Security testing

### 11.1 Burp Suite

**What it is:** A web application security testing platform from PortSwigger. It is designed for authorized testing of applications and APIs.

**Main capabilities**
- Dashboard for monitoring scans, tasks, and testing activity.
- Target/Site Map for understanding an application's pages, endpoints, and attack surface.
- Built-in browser configured to work with Burp's proxy.
- Proxy to intercept, inspect, and modify HTTP/WebSocket traffic between a browser/client and a target application.
- Repeater to edit and resend individual requests repeatedly.
- Intruder to automate customized request variations during authorized testing.
- Scanner (Professional) to crawl and audit web applications for supported vulnerability classes.
- Sequencer to analyze randomness in session tokens and other security-sensitive values.
- Decoder to encode/decode, hash, and transform data such as tokens.
- Comparer to visually diff requests/responses or other data.
- Logger, Inspector, message editor, search, Organizer, and traffic filters.
- Collaborator for investigating out-of-band interactions and vulnerabilities.
- DOM Invader and other specialist browser-side testing tools.
- Extensions through the BApp ecosystem and APIs.
- Professional agent/MCP capabilities to let approved AI clients use selected Burp tools, with monitoring and control.

**Best for:** Security professionals and developers testing their own web applications and APIs for vulnerabilities. Use only against systems for which you have explicit authorization and a defined testing scope.

**Official pages:** [Burp Suite tools](https://portswigger.net/burp/documentation/desktop/tools) · [Burp Suite documentation](https://portswigger.net/burp/documentation)

---

## 12. UI/UX design, graphics, and diagramming

### 12.1 Figma

**What it is:** A collaborative product-design platform used for interface design, prototyping, design systems, whiteboarding, and developer handoff.

**Main capabilities**
- Design web, mobile, and other digital interfaces using frames, layers, vector tools, text, constraints, and layout features.
- Create reusable components, variants, styles, and shared libraries for design systems.
- Collaborate in real time with comments, multiplayer editing, sharing, and version/history workflows.
- Build interactive prototypes with links, transitions, overlays, flows, and device previews.
- Use FigJam for brainstorming, workshops, diagrams, journey maps, and research synthesis.
- Use Dev Mode to inspect design properties, measurements, assets, code snippets, and differences between design versions.
- Manage variables, tokens, and design-system values in supported workflows.
- Use plugins, widgets, and integrations with tools such as Jira, Storybook, and GitHub.
- Use Figma Make and other AI-assisted features where available.
- Additional Figma products may include Slides, Draw, Sites, and Buzz; access and capabilities depend on product status and plan.

**Best for:** Designing app/web interfaces, testing flows before coding, creating design systems, and handing accurate specs to developers.

**Official pages:** [What is Figma?](https://help.figma.com/hc/en-us/articles/14563969806359-What-is-Figma) · [Dev Mode guide](https://help.figma.com/hc/en-us/articles/15023124644247-Guide-to-Dev-Mode-in-Figma)

### 12.2 Adobe Illustrator

**What it is:** A vector-graphics application used to create scalable illustrations, icons, logos, diagrams, and other visual assets.

**Main capabilities**
- Create and edit vector paths, shapes, lines, curves, and typography.
- Use the Pen, Pencil, Shape, and other drawing/editing tools.
- Combine, subtract, intersect, and reshape objects using path and shape operations.
- Manage layers, groups, artboards, appearance, strokes, fills, gradients, patterns, and effects.
- Work with typography, text on a path, glyphs, and font features.
- Use symbols, reusable assets, brushes, swatches, and graphic styles.
- Import/export common graphic formats and prepare assets for print, web, and app interfaces.
- Collaborate with Creative Cloud libraries and linked assets.
- Use AI-assisted vector/image features where supported by the current Illustrator version and subscription.

**Best for:** Logos, icons, vector illustrations, scalable graphics, and design assets that need to remain sharp at different sizes.

**Official pages:** [Adobe Illustrator](https://www.adobe.com/products/illustrator.html) · [Illustrator tutorials](https://helpx.adobe.com/illustrator/tutorials.html)

### 12.3 Adobe Photoshop

**What it is:** A raster-image editor and creative application for photo editing, compositing, painting, retouching, and digital assets.

**Main capabilities**
- Edit images with layers, masks, selections, adjustment layers, blend modes, and smart objects.
- Retouch and repair images using tools such as Healing, Clone, Remove, and related corrections.
- Use selections, paths, channels, and masking for precise image isolation.
- Create artwork with brushes, shapes, type, gradients, filters, and effects.
- Use artboards and multiple canvases for related designs.
- Composite multiple images and manage color, resolution, and export settings.
- Use Generative Fill, Generative Expand, and other Firefly-powered AI features where available.
- Work with cloud documents, Creative Cloud libraries, and linked assets.
- Export web graphics, app assets, and print-ready artwork.

**Best for:** Image editing, promotional assets, visual effects, textures, and raster graphics. It is not a substitute for a vector design tool when scalable paths are required.

**Official pages:** [Photoshop features](https://www.adobe.com/products/photoshop/features.html) · [Photoshop help](https://helpx.adobe.com/photoshop/user-guide.html)

### 12.4 Penpot

**What it is:** An open-source design and prototyping platform focused on collaboration between designers and developers.

**Main capabilities**
- Vector-based interface design using SVG-oriented design structures.
- Reusable components, libraries, and design-system assets.
- Flex Layout and CSS Grid-style layout tools for responsive interface design.
- Custom font management.
- Interactive prototypes with hotspots, flows, overlays, transitions, and scroll behavior.
- Shareable previews and collaborative review.
- Inspectable design/code properties and export for developer handoff.
- Collaboration, integrations, and self-hosting possibilities depending on deployment model.
- Open formats and standards-oriented outputs to reduce design-tool lock-in.

**Best for:** UI design and prototyping where open-source tooling, inspectable CSS/SVG, and designer-developer collaboration are priorities.

**Official pages:** [Penpot features](https://penpot.app/features) · [Design tool](https://penpot.app/design/design-tool) · [Prototyping](https://penpot.app/design/prototyping)

### 12.5 draw.io / diagrams.net

**What it is:** A diagramming tool available online, as a desktop app, and through integrations with other platforms.

**Main capabilities**
- Create flowcharts, process diagrams, org charts, UML diagrams, ER diagrams, network diagrams, architecture diagrams, and other visual models.
- Use shapes, connectors, layers, formatting, containers, and reusable libraries.
- Arrange and align elements and use templates for common diagram types.
- Import/export supported diagram and image formats.
- Store diagrams in supported locations such as local device storage, browser, Google Drive, OneDrive, GitHub/GitLab, and other integrations.
- Use a desktop application for offline diagram editing.
- Collaborate or embed diagrams through supported integrations and document platforms.
- Keep diagram data under the chosen storage provider rather than relying on a separate central diagram-file store in the standard editor workflow.

**Best for:** System architecture, database relationship diagrams, network layouts, process flows, and technical documentation.

**Official pages:** [draw.io features](https://www.drawio.com/docs/features/) · [Offline use](https://www.drawio.com/docs/manual/editor/offline/) · [diagrams.net editor](https://app.diagrams.net/)

---

## 13. Project management, documentation, and team communication

### 13.1 Jira

**What it is:** Atlassian's work and issue-tracking platform, widely used by software teams for Agile planning and delivery.

**Main capabilities**
- Track work as issues such as bugs, tasks, stories, and requests.
- Configure workflows, statuses, issue types, fields, priorities, labels, and ownership.
- Use Scrum boards and sprints or Kanban boards for continuous flow.
- Plan backlogs, releases, epics, projects, timelines, dependencies, and roadmaps.
- Use reports and dashboards to monitor delivery, workload, and project progress.
- Automate repetitive work using rules and triggers.
- Link code branches, commits, builds, pull requests, and deployments through development integrations.
- Connect Jira with Confluence, Bitbucket, GitHub, Slack, Figma, and thousands of Marketplace apps.
- Use Goals and cross-team planning features where available.
- Connect work items to AI coding agents and agent workflows in supported plans.

**Best for:** Teams that need structured issue tracking, Agile planning, workflows, reporting, and enterprise integrations.

**Official pages:** [Jira features](https://www.atlassian.com/software/jira/features) · [Jira getting started](https://www.atlassian.com/software/jira/guides/getting-started/introduction)

### 13.2 Linear

**What it is:** A software project and issue-tracking system built around fast workflows and product-engineering planning.

**Main capabilities**
- Track issues for bugs, features, tasks, requests, and follow-up work.
- Organize work by teams, projects, cycles, labels, priorities, assignees, and statuses.
- Customize team workflows and triage incoming work.
- Use projects to coordinate related issues and deliverables.
- Use initiatives to group projects around company goals and long-range objectives.
- Plan cycles/iterations and review progress across teams.
- Visualize work through list, board, and other views.
- Use roadmaps, project updates, and reporting/insights in supported workflows.
- Automate work and connect development tools using integrations and APIs.
- Use AI-assisted features and agent integrations where available.

**Best for:** Product and engineering teams that want lightweight, fast issue tracking and project planning without a large Jira-style configuration layer.

**Official pages:** [Linear docs](https://linear.app/docs) · [Conceptual model](https://linear.app/docs/conceptual-model) · [Initiatives](https://linear.app/docs/initiatives)

### 13.3 Trello

**What it is:** A visual work-management tool based on boards, lists, and cards.

**Main capabilities**
- Create boards for projects or workflows, lists for stages, and cards for tasks.
- Assign members, due dates, labels, checklists, descriptions, attachments, and comments to cards.
- Move cards between lists to reflect status and progress.
- Use templates and automation through Butler to reduce routine work.
- Use Power-Ups to connect external apps and add specialized functionality.
- Use board, timeline, calendar, dashboard, and other views depending on plan.
- Collaborate through notifications, mentions, and shared boards.
- Use web and mobile applications, with some offline support in mobile scenarios.
- Link Jira and other Atlassian work items/cards in supported integrations.

**Best for:** Simple visual task tracking, small projects, personal workflows, and teams that prefer a Kanban-style board.

**Official pages:** [Trello](https://www.atlassian.com/software/trello) · [Trello features](https://trello.com/features)

### 13.4 Notion

**What it is:** A connected workspace that combines documents, wikis, databases, and project tracking.

**Main capabilities**
- Write docs and notes with rich text, blocks, embeds, tables, and media.
- Build team wikis and nested knowledge bases with pages and permissions.
- Create databases with properties, relations, rollups, filters, sorts, and multiple views.
- Track tasks and projects through table, board, calendar, timeline, and other database views.
- Use templates, linked databases, forms, buttons, and automations where supported.
- Collaborate through comments, mentions, sharing, and real-time editing.
- Search across workspace content and connected services with supported search features.
- Use Notion AI for writing, summarization, Q&A, meeting notes, and workspace-related assistance where licensed.
- Create custom agents and connect external tools/data in supported plans.
- Integrate with Slack, GitHub, Google Drive, and other apps.

**Best for:** Combining technical documentation, requirements, project notes, internal knowledge, and lightweight workflows in one workspace.

**Official pages:** [Notion product](https://www.notion.com/product/notion) · [Notion Help Center](https://www.notion.com/help)

### 13.5 Confluence

**What it is:** Atlassian's knowledge-management and team-documentation workspace.

**Main capabilities**
- Create pages and spaces to organize project, team, and company documentation.
- Edit pages collaboratively in real time and use comments, mentions, reactions, and notifications.
- Track page versions, compare edits, and restore earlier versions.
- Use a structured content tree and search to organize and retrieve knowledge.
- Start from templates for requirements, decisions, meeting notes, retrospectives, project plans, and other documents.
- Use macros and embedded content to add dynamic or interactive components.
- Use Whiteboards for brainstorming, diagrams, and visual planning.
- Use Databases to organize and visualize information in structured views where available.
- Integrate with Jira and other Atlassian products, plus Marketplace apps.
- Apply permissions, access controls, and enterprise administration features depending on plan.

**Best for:** Technical specifications, architecture records, runbooks, onboarding guides, meeting notes, and shared organizational knowledge.

**Official pages:** [Confluence features](https://www.atlassian.com/software/confluence/features) · [Confluence documentation](https://confluence.atlassian.com/)

### 13.6 Slack

**What it is:** A team messaging and collaboration platform that connects conversations, files, apps, and lightweight workflow automation.

**Main capabilities**
- Channels for public/private team, project, and topic-based communication.
- Direct messages, group messages, threaded replies, mentions, reactions, and file sharing.
- Slack Connect for collaboration with external organizations.
- Huddles for live audio/video and collaborative working sessions.
- Clips for recorded audio/video messages.
- Canvas for structured notes and shared project information.
- Lists for tracking tasks and lightweight workflows.
- Workflow Builder for no-code process automation.
- Search across messages, files, and connected sources, with plan-dependent features.
- Apps and integrations with developer tools such as GitHub, Jira, CI systems, and monitoring services.
- Notifications, reminders, and enterprise controls; AI summaries and other AI capabilities where available.

**Best for:** Engineering-team communication, incident coordination, notifications from CI/CD and monitoring systems, and cross-team collaboration.

**Official pages:** [Slack features](https://slack.com/features) · [Canvas](https://slack.com/features/canvas) · [Slack platform API](https://api.slack.com/)

---

## 14. Operating-system, terminal, remote-access, and file-transfer tools

### 14.1 Windows Terminal

**What it is:** A modern Windows terminal host for command-line shells and applications.

**Main capabilities**
- Run PowerShell, Command Prompt, WSL distributions, SSH sessions, and other command-line applications.
- Open multiple tabs and split panes.
- Configure named profiles with custom startup commands, icons, fonts, colors, and working directories.
- Customize themes, backgrounds, transparency, key bindings, and settings through a configuration file/UI.
- Use Unicode and UTF-8 character support and GPU-accelerated text rendering.
- Copy/paste, search, select text, and manage terminal sessions.
- Launch profiles and commands with custom shortcuts and command-line options.

**Best for:** Keeping several shells and remote sessions organized in one Windows application.

**Official pages:** [Windows Terminal overview](https://learn.microsoft.com/en-us/windows/terminal/) · [Windows Terminal documentation](https://learn.microsoft.com/en-us/windows/terminal/)

### 14.2 PowerShell

**What it is:** A cross-platform command shell, scripting language, and automation framework built around .NET objects.

**Main capabilities**
- Run commands and chain operations through an object-based pipeline.
- Use tab completion, command prediction, aliases, history, and built-in help.
- Write scripts, functions, classes, and modules for repeatable automation.
- Work with files, processes, services, registry, users, networking, and system configuration.
- Process common structured formats such as JSON, CSV, and XML.
- Use .NET types and APIs directly in scripts.
- Automate Windows administration, cloud services, databases, CI/CD tasks, and infrastructure through modules.
- Perform remote administration with supported remoting mechanisms.
- Run on Windows, Linux, and macOS (PowerShell 7+).

**Best for:** Windows administration, automation, deployment scripting, and system operations. It is also useful inside developer CI workflows.

**Official pages:** [What is PowerShell?](https://learn.microsoft.com/en-us/powershell/scripting/overview) · [PowerShell documentation](https://learn.microsoft.com/en-us/powershell/)

### 14.3 Ubuntu

**What it is:** A Linux distribution commonly used on developer workstations, servers, cloud systems, containers, and CI runners.

**Main capabilities relevant to developers**
- Linux shell and standard development utilities for compiling, scripting, networking, and automation.
- Package management through APT and repositories; Snap support for supported applications.
- Access to language runtimes, compilers, databases, web servers, containers, and developer packages.
- Server deployment and administration, including users, services, systemd, firewall, networking, storage, and security configuration.
- Desktop environment for local development and general computing.
- Regular security updates and long-term-support release options.
- Support for containers, virtualization, cloud environments, and major developer tools.
- Broad hardware and GPU support depending on system and driver configuration.

**Best for:** Linux-based development, web/backend hosting, command-line work, container environments, and production-like local development. Ubuntu Desktop and Ubuntu Server are different installation profiles for different use cases.

**Official pages:** [Ubuntu Desktop](https://ubuntu.com/desktop) · [Ubuntu for developers](https://ubuntu.com/desktop/developers) · [Ubuntu Server documentation](https://ubuntu.com/server/docs/)

### 14.4 Windows Subsystem for Linux (WSL)

**What it is:** A Windows feature that lets developers run Linux distributions and tools alongside Windows without traditional dual-booting.

**Main capabilities**
- Install Linux distributions such as Ubuntu and Debian through supported installation/import workflows.
- Run Linux command-line tools, shells, utilities, and ELF binaries.
- Use WSL 2's lightweight virtualized Linux kernel environment.
- Access Windows files from Linux and Linux files from Windows through supported filesystem paths.
- Run Linux development tools and servers alongside Windows IDEs.
- Integrate with VS Code and other editors for remote development.
- Support Linux GUI applications and GPU compute in supported configurations/drivers.
- Configure systemd, networking, resource limits, DNS, mounts, and distribution settings where supported.
- Run Docker and container development workflows through supported integration.

**Best for:** Windows developers who need a Linux shell, Linux-compatible toolchain, containers, or server-like environment without replacing Windows.

**Official pages:** [What is WSL?](https://learn.microsoft.com/en-us/windows/wsl/about) · [WSL documentation](https://learn.microsoft.com/en-us/windows/wsl/)

### 14.5 PuTTY

**What it is:** A collection of Windows networking and remote-access tools, best known for its SSH terminal client.

**Main capabilities**
- Establish SSH terminal sessions to remote Linux/Unix servers and network devices.
- Support Telnet, serial, and other connection modes supported by the current release.
- Configure host, port, terminal behavior, forwarding, authentication, and session settings.
- Save named sessions for repeated connections.
- Use PuTTYgen to generate and manage supported SSH key pairs.
- Use Pageant as an SSH authentication agent.
- Transfer files with companion tools such as PSCP and PSFTP (SCP/SFTP workflows).
- Use command-line options and automation-friendly invocation where supported.

**Best for:** Connecting securely to remote servers and network equipment from Windows. For modern workflows, OpenSSH is also available on Windows and may be simpler to integrate with scripts.

**Official pages:** [PuTTY home](https://www.chiark.greenend.org.uk/~sgtatham/putty/) · [PuTTY documentation](https://the.earth.li/~sgtatham/putty/latest/htmldoc/)

### 14.6 WinSCP

**What it is:** A Windows file manager and file-transfer client for local-to-remote file operations.

**Main capabilities**
- Transfer files using SFTP, SCP, FTP, FTPS, WebDAV, and S3-compatible connections as supported.
- Use graphical Explorer-style or Commander-style interfaces.
- Drag and drop files, browse remote folders, rename, move, delete, and create directories.
- Synchronize local and remote directories in manual or automated modes.
- Queue transfers and resume interrupted transfers.
- Save site/session settings and use supported password, key, keyboard-interactive, and Kerberos authentication.
- Integrate with Pageant and PuTTY SSH settings.
- Use scripting, command-line automation, and a .NET assembly for advanced workflows.
- Use the built-in text editor and portable configuration options.

**Best for:** Uploading website files, moving application builds, and managing files on a remote server securely.

**Official pages:** [Introducing WinSCP](https://winscp.net/eng/docs/introduction) · [WinSCP documentation](https://winscp.net/eng/docs/start)

### 14.7 FileZilla

**What it is:** A cross-platform file-transfer client; the FileZilla Server product is separate.

**Main capabilities**
- Connect using FTP, FTPS, and SFTP.
- Manage saved connection profiles using Site Manager.
- Browse local and remote directories side by side.
- Drag and drop uploads/downloads and queue multiple transfers.
- Resume interrupted transfers and handle large files.
- Use tabs for multiple simultaneous sessions.
- Bookmark frequently used directories.
- Compare directories and filter files.
- Configure transfer speed limits, proxies, keep-alive behavior, and connection settings.
- View session logs and search remote files.
- Edit remote files through the configured editor workflow.

**Best for:** Straightforward FTP/SFTP file transfer. Prefer SFTP or FTPS over unencrypted FTP when security matters.

**Official pages:** [FileZilla Client](https://filezilla-project.org/client_features.php) · [FileZilla project](https://filezilla-project.org/)

### 14.8 Process Monitor (Procmon)

**What it is:** A Windows Sysinternals diagnostic tool for real-time file-system, Registry, and process/thread activity.

**Main capabilities**
- Capture file-system, Registry, and process/thread operations as they occur.
- Apply powerful non-destructive filters without discarding captured events.
- Inspect detailed event properties such as paths, operations, user/session information, and process details.
- View process image paths and command lines.
- Capture thread stacks and resolve symbols to investigate what triggered an operation.
- Display process trees and relationships among processes in a trace.
- Configure columns and filter on fields not currently shown in the table.
- Write logs to disk and preserve them in a native format for later analysis.
- Support boot-time logging and advanced troubleshooting workflows.

**Best for:** Investigating why a Windows application cannot access a file or registry key, identifying unexpected process behavior, and diagnosing complex system issues. It is a diagnostic tool, not a general-purpose performance dashboard.

**Official pages:** [Process Monitor](https://learn.microsoft.com/en-us/sysinternals/downloads/procmon) · [Sysinternals tools](https://learn.microsoft.com/en-us/sysinternals/)

---

## 15. How the tools fit together

A developer normally uses several tools together. The following are example workflows, not mandatory stacks.

### 15.1 Build a web application

1. **Plan:** Jira or Linear for issues, priorities, and project milestones.
2. **Design:** Figma or Penpot for screens, user flows, and design handoff.
3. **Code:** VS Code, Cursor, or a language-specific IDE.
4. **Research:** MDN for web-platform details; Stack Overflow for specific community questions.
5. **Dependencies:** npm for JavaScript/TypeScript packages; PyPI, NuGet, or Maven Central for other ecosystems.
6. **Version control:** Git locally and GitHub/GitLab remotely.
7. **API work:** Postman, Insomnia, or Bruno for backend requests and tests; Swagger UI to publish an OpenAPI-driven reference.
8. **Database:** DBeaver, TablePlus, pgAdmin, or a platform-specific console.
9. **Test:** Jest for unit/component tests and Playwright for end-to-end browser tests.
10. **Debug:** Chrome DevTools for client-side inspection; Sentry for deployed errors and traces.
11. **Quality/security:** SonarQube for static analysis and Burp Suite for authorized security testing.
12. **Build/deploy:** Docker for packaging; GitHub Actions or Jenkins for CI/CD; Terraform for infrastructure; Kubernetes for container orchestration when scale/complexity requires it.
13. **Operate:** Sentry, logs, alerts, and Slack for incident coordination.

### 15.2 Build an Android application

- Design screens and journeys in Figma or Penpot.
- Implement in Android Studio using Kotlin/Java and Gradle.
- Use Git and GitHub/GitLab for source history and pull requests.
- Use a database/backend tool such as Supabase Studio or a database GUI for backend administration.
- Test with Android emulators, physical devices, unit tests, and UI automation.
- Use Postman/Bruno to validate backend APIs.
- Use Sentry or another crash/monitoring service for production diagnostics.
- Automate builds and checks with GitHub Actions or Jenkins.

### 15.3 Build and operate a backend service

- Write code in VS Code, IntelliJ IDEA, PyCharm, or Visual Studio.
- Define and test APIs in Postman/Insomnia/Bruno.
- Store relational data in PostgreSQL/MySQL and manage it using pgAdmin, MySQL Workbench, DBeaver, or TablePlus.
- Containerize the application and dependencies with Docker and Compose.
- Use GitHub Actions or Jenkins to run tests and create release images.
- Store images in Docker Hub or another registry.
- Deploy to servers or Kubernetes depending on requirements.
- Manage infrastructure with Terraform.
- Monitor logs, errors, traces, uptime, and performance with Sentry and other observability tools.

### 15.4 Work on an existing company codebase

- Read the README, architecture notes, issue tracker, and deployment/runbook documentation first.
- Clone the repository with Git or GitHub Desktop.
- Open it in the team's agreed editor/IDE and install the project's documented extensions/toolchain.
- Read project instructions such as `AGENTS.md`, `CLAUDE.md`, or other contributor notes before using an AI agent.
- Reproduce the problem, inspect logs, run the test suite, and use debugger/browser/database tools as appropriate.
- Create a separate feature branch, implement the smallest safe change, and inspect the diff.
- Run relevant tests, linting, static analysis, and security checks before committing.
- Push the branch and open a pull/merge request for review.
- Let CI validate the change; merge only after review and required checks pass.

---

## 16. Suggested toolsets by developer role

These are practical starting combinations, not claims that every professional uses the same products.

| Role | Useful combination | Why |
|---|---|---|
| Frontend developer | VS Code or Cursor, Figma, Git, GitHub, Chrome DevTools, Jest, Playwright, Postman/Bruno, Sentry | UI implementation, browser debugging, automated testing, API work, and production diagnostics |
| Backend developer | VS Code/IntelliJ/PyCharm/Visual Studio, Git, GitHub/GitLab, Postman/Insomnia, DBeaver/pgAdmin, Docker, Jest or language-specific tests, Sentry | API, database, service, testing, and runtime workflows |
| Android developer | Android Studio, Git, GitHub, Figma, Postman, emulator/physical devices, Sentry | Native mobile development and backend integration |
| iOS developer | Xcode, Git, Figma, Instruments, TestFlight/App Store tooling, Sentry or equivalent | Apple-platform build, test, profile, and distribution workflows |
| Full-stack developer | VS Code/Cursor, Git, GitHub, Postman, DBeaver, Docker, Playwright, Jest, Figma, Sentry | Frontend and backend work across a single application |
| DevOps/platform engineer | Linux/Ubuntu, PowerShell, Windows Terminal, Docker, Kubernetes, Terraform, GitHub Actions/Jenkins, GitLab/GitHub, Sentry | Infrastructure, automation, orchestration, and service operations |
| Database developer/DBA | DBeaver, pgAdmin, MySQL Workbench, TablePlus, Redis Insight, Git, backup/monitoring tools | Querying, schema design, data administration, and database troubleshooting |
| QA/test automation engineer | Playwright, Jest, Postman, Bruno, Chrome DevTools, GitHub Actions/Jenkins, Sentry | Functional, API, browser, regression, and CI testing |
| Security tester | Burp Suite, browser DevTools, Git, issue tracker, approved test environment | Authorized application-security assessment and reproducible reporting |
| UI/UX designer working with developers | Figma or Penpot, FigJam/draw.io, Jira/Linear, Slack, GitHub | Design, prototyping, specs, team coordination, and handoff |

---

## 17. Important selection and security checks

1. **Do not install everything.** Pick tools that solve a current problem and fit the technology stack used by the project.
2. **Check the platform.** Xcode requires macOS; Visual Studio is primarily Windows; database clients, terminals, and transfer tools have different OS support.
3. **Check plan limits.** AI agents, advanced security scans, collaboration, cloud runners, private registries, monitoring retention, and enterprise administration may require paid plans.
4. **Check current documentation.** Products change quickly. Confirm the exact version and the feature's current status before designing a workflow around it.
5. **Protect production.** Avoid experimenting directly on production databases or servers. Use local, development, or staging environments and backups.
6. **Protect credentials.** Never commit API keys, passwords, private keys, service-role keys, or production secrets into a public repository. Use environment variables and a suitable secrets manager.
7. **Review AI changes.** An AI coding assistant can make incorrect assumptions, change unrelated files, expose secrets, or introduce insecure code. Inspect diffs, run tests, and review permissions.
8. **Use security tools lawfully.** Burp Suite and similar scanners should only be used on systems you own or are explicitly authorized to test.
9. **Use trusted dependencies.** Review package maintainers, release history, licenses, provenance, permissions, and known vulnerabilities before adding dependencies.
10. **Keep the toolchain reproducible.** Document language/runtime versions, package lockfiles, environment variables, database migrations, Docker configurations, and build steps so another developer can reproduce the project.
11. **Do not confuse similar products.** Git is version control; GitHub/GitLab host and extend Git. OpenAPI is a specification; Swagger UI renders it. Docker builds/runs containers; Kubernetes orchestrates container workloads. Sentry observes software behavior; it does not replace a test suite.

---

## 18. Official source index

The links below are the official vendor, maintainer, or product documentation pages used as the starting points for the summaries above. When a feature is only available in a specific edition, plan, operating system, or release, consult that product's current plan/version page before relying on it.

### Research and documentation
- [Stack Overflow Help](https://stackoverflow.com/help)
- [MDN Web Docs](https://developer.mozilla.org/en-US/docs/MDN)
- [DevDocs](https://devdocs.io/)

### Editors and IDEs
- [Visual Studio Code Docs](https://code.visualstudio.com/docs)
- [Visual Studio Docs](https://learn.microsoft.com/en-us/visualstudio/)
- [IntelliJ IDEA Features](https://www.jetbrains.com/idea/features/)
- [PyCharm Features](https://www.jetbrains.com/pycharm/features/)
- [Android Studio Docs](https://developer.android.com/studio)
- [Xcode Documentation](https://developer.apple.com/documentation/xcode)
- [Eclipse IDE](https://www.eclipse.org/ide/)
- [Cursor Help](https://cursor.com/help)
- [Vim Documentation](https://www.vim.org/docs.php)

### AI coding
- [GitHub Copilot Docs](https://docs.github.com/en/copilot)
- [Claude Code Docs](https://code.claude.com/docs/en/overview)
- [OpenAI Codex](https://openai.com/codex/)
- [Codex CLI Docs](https://learn.chatgpt.com/docs/cli)

### Version control and code hosting
- [Git Reference](https://git-scm.com/docs)
- [GitHub Docs](https://docs.github.com/en)
- [GitLab Docs](https://docs.gitlab.com/)
- [GitHub Desktop Docs](https://docs.github.com/en/desktop)
- [GitKraken Client](https://www.gitkraken.com/git-client)
- [Sourcetree](https://www.atlassian.com/software/sourcetree)

### APIs and connectivity
- [Postman Docs](https://learning.postman.com/docs/)
- [Insomnia Docs](https://developer.konghq.com/insomnia/)
- [Bruno Docs](https://docs.usebruno.com/)
- [Swagger UI](https://swagger.io/tools/swagger-ui/)
- [ngrok Docs](https://ngrok.com/docs/)

### Databases and backend
- [DBeaver Features](https://dbeaver.com/features/)
- [pgAdmin Features](https://www.pgadmin.org/features/)
- [MySQL Workbench Features](https://www.mysql.com/products/workbench/features.html)
- [TablePlus Docs](https://tableplus.com/docs/overview)
- [Redis Insight Docs](https://redis.io/docs/latest/integrate/redisinsight/)
- [Supabase Docs](https://supabase.com/docs)

### Registries and reusable assets
- [npm Docs](https://docs.npmjs.com/)
- [PyPI](https://pypi.org/)
- [Python Packaging User Guide](https://packaging.python.org/en/latest/)
- [Maven Central](https://central.sonatype.com/)
- [NuGet Docs](https://learn.microsoft.com/en-us/nuget/)
- [Docker Hub Docs](https://docs.docker.com/docker-hub/)
- [Hugging Face Docs](https://huggingface.co/docs)

### Containers, DevOps, infrastructure
- [Docker Desktop Docs](https://docs.docker.com/desktop/)
- [Kubernetes Docs](https://kubernetes.io/docs/)
- [Jenkins Docs](https://www.jenkins.io/doc/)
- [GitHub Actions Docs](https://docs.github.com/en/actions)
- [Terraform Docs](https://developer.hashicorp.com/terraform/docs)

### Testing, observability, quality, security
- [Chrome DevTools Docs](https://developer.chrome.com/docs/devtools)
- [Sentry Docs](https://docs.sentry.io/)
- [Jest Docs](https://jestjs.io/docs/getting-started)
- [Playwright Docs](https://playwright.dev/docs/intro)
- [SonarQube Server Docs](https://docs.sonarsource.com/sonarqube-server)
- [Burp Suite Docs](https://portswigger.net/burp/documentation)

### Design and diagramming
- [Figma Learn](https://help.figma.com/)
- [Adobe Illustrator](https://www.adobe.com/products/illustrator.html)
- [Adobe Photoshop Features](https://www.adobe.com/products/photoshop/features.html)
- [Penpot Features](https://penpot.app/features)
- [draw.io Features](https://www.drawio.com/docs/features/)

### Project management and collaboration
- [Jira Features](https://www.atlassian.com/software/jira/features)
- [Linear Docs](https://linear.app/docs)
- [Trello](https://www.atlassian.com/software/trello)
- [Notion Product](https://www.notion.com/product/notion)
- [Confluence Features](https://www.atlassian.com/software/confluence/features)
- [Slack Features](https://slack.com/features)

### System, terminal, remote access, file transfer
- [Windows Terminal Docs](https://learn.microsoft.com/en-us/windows/terminal/)
- [PowerShell Docs](https://learn.microsoft.com/en-us/powershell/)
- [Ubuntu Desktop](https://ubuntu.com/desktop)
- [WSL Docs](https://learn.microsoft.com/en-us/windows/wsl/)
- [PuTTY](https://www.chiark.greenend.org.uk/~sgtatham/putty/)
- [WinSCP Docs](https://winscp.net/eng/docs/start)
- [FileZilla Client](https://filezilla-project.org/)
- [Process Monitor](https://learn.microsoft.com/en-us/sysinternals/downloads/procmon)

---

**End of directory.**
