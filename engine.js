/* ==========================================================================
   Cloud DevOps Hub — Local & Fallback Interview Intelligence Engine
   Mirrors InterviewX's exact API contracts & logic:
     - 15 tailored questions across 3 rounds (5 per round)
     - Adaptive follow-up probe trigger (Q#6+, maxProbes: 3, <70 words /
       missing action verb / missing measurable metric)
     - Multi-dimensional scoring (Relevance, Structure, Clarity, Evidence)
     - Role Evidence Map (JD skills mapped to candidate proof)
     - Answer Retry Lab comparison (before/after delta & coach verdict)
     - Private coaching gap memory in localStorage (no video/résumé/transcript)
   ========================================================================== */

(function (global) {
  "use strict";

  const MEMORY_KEY = "cdh-coaching-memory-v1";

  const SKILL_CATALOG = [
    { key: "aws", label: "AWS (EC2, VPC, IAM, S3, EKS)", match: /\b(aws|ec2|s3|vpc|iam|rds|lambda|cloudwatch|eks|boto3|route ?53)\b/i, category: "Cloud Architecture" },
    { key: "azure", label: "Microsoft Azure & AKS", match: /\b(azure|aks|azure devops|ado|arm|bicep|azure openai|entra)\b/i, category: "Cloud Architecture" },
    { key: "gcp", label: "GCP & GKE", match: /\b(gcp|google cloud|gke|vertex ai|cloud run|bigquery)\b/i, category: "Cloud Architecture" },
    { key: "linux", label: "Linux & Shell Scripting", match: /\b(linux|bash|shell|systemd|ssh|cron|ubuntu|rhel|centos|troubleshooting)\b/i, category: "Systems" },
    { key: "docker", label: "Docker & Containers", match: /\b(docker|container|dockerfile|compose|image|registry|ecr|acr)\b/i, category: "Containers" },
    { key: "kubernetes", label: "Kubernetes & Helm", match: /\b(kubernetes|k8s|helm|pod|deployment|ingress|hpa|argocd|gitops)\b/i, category: "Containers" },
    { key: "terraform", label: "Terraform & IaC", match: /\b(terraform|iac|state|module|drift|cloudformation|opentofu)\b/i, category: "IaC" },
    { key: "ansible", label: "Ansible & Config Mgmt", match: /\b(ansible|playbook|role|inventory|hardening)\b/i, category: "IaC" },
    { key: "cicd", label: "CI/CD Pipelines", match: /\b(jenkins|ci\/cd|cicd|pipeline|github actions|gitlab|webhook|build|release)\b/i, category: "CI/CD" },
    { key: "git", label: "Git & Branching Workflows", match: /\b(git|github|gitlab|branching|pull request|merge|rollback)\b/i, category: "CI/CD" },
    { key: "observability", label: "Prometheus, Grafana & SRE", match: /\b(prometheus|grafana|alert|slo|sli|sla|mttr|elk|datadog|monitoring|observability|tracing)\b/i, category: "Observability" },
    { key: "devsecops", label: "DevSecOps & Security", match: /\b(devsecops|trivy|sonarqube|sast|dast|vault|secret|rbac|compliance|owasp|security)\b/i, category: "Security" },
    { key: "aiops", label: "AIOps, MLOps & GenAI", match: /\b(aiops|mlops|genai|llm|agentic|openai|gemini|python|mcp|rag|automation)\b/i, category: "AI & Automation" },
    { key: "networking", label: "Networking & Load Balancing", match: /\b(vpc|subnet|nat|alb|nlb|ingress|dns|tls|ssl|firewall|security group|load balanc)\b/i, category: "Networking" },
    { key: "finops", label: "Cost Optimization / FinOps", match: /\b(cost|finops|billing|spot|reserved|autoscal|right[- ]?siz|budget)\b/i, category: "Architecture" }
  ];

  const ACTION_VERB_RE = /\b(built|designed|implemented|automated|migrated|deployed|reduced|improved|configured|troubleshot|resolved|created|architected|led|owned|scaled|secured|optimized|monitored|wrote|integrated|refactored|provisioned|debugged|fixed|cut|saved|increased|established|streamlined|containerized)\b/i;
  const METRIC_RE = /(\b\d+(\.\d+)?\s*(%|percent|ms|sec|seconds|min|minutes|hrs|hours|days|x|times|lpa|usd|\$|₹|inr|nodes|pods|clusters|services|envs|environments|users|rps|req\/s|gb|tb|mb)\b|\bp95\b|\bp99\b|\b99\.\d+%\b|\bmttr\b|\brto\b|\brpo\b|\bsla\b|\bslo\b|\bzero[- ]downtime\b|\bfrom\s+\d+\s+to\s+\d+)/i;
  const STRUCTURE_RE = /\b(first|second|then|next|after that|because|so that|result|outcome|impact|situation|task|action|trade[- ]?off|challenge|approach|finally|measured|before|after)\b/i;
  const FILLER_VAGUE_RE = /\b(hardworking|quick learner|team player|passionate|good communication|basically|stuff|things|somehow|kind of|maybe|i think we just)\b/gi;

  const SAMPLE_PRESETS = {
    "Multi-Cloud DevOps Engineer": {
      role: "Multi-Cloud DevOps Engineer",
      experience: "2–4 years",
      type: "Technical + System Design",
      jd: "We are hiring a Multi-Cloud DevOps Engineer (AWS, Azure, GCP) to build production-grade CI/CD pipelines using Jenkins and GitHub Actions, manage containerized workloads on Kubernetes (EKS/GKE/AKS) with Helm, and automate infrastructure using Terraform and Ansible. You will implement observability with Prometheus and Grafana, harden pipelines with DevSecOps tools (SonarQube, Trivy), optimize cloud costs, and troubleshoot Linux production incidents to maintain 99.9% uptime.",
      resume: "Cloud & DevOps Engineer with 3 years of experience managing AWS (EC2, VPC, S3, IAM, RDS, EKS) and GCP workloads. Built declarative Jenkins CI/CD pipelines reducing deployment time from 45 minutes to 9 minutes across 12 microservices. Automated multi-environment VPC and EKS provisioning using modular Terraform state stored in S3 with DynamoDB locking. Containerized Java and Node.js apps with multi-stage Dockerfiles, deployed to Kubernetes with Helm and HPA autoscaling. Configured Prometheus and Grafana dashboards cutting MTTR by 35%. Completed Linux shell scripting automation for daily backup verification and IAM key rotation."
    },
    "AWS DevSecOps & SRE": {
      role: "AWS DevSecOps & SRE",
      experience: "3–5 years",
      type: "Production Troubleshooting",
      jd: "Looking for an AWS DevSecOps & Site Reliability Engineer experienced in IAM least-privilege, VPC networking, Kubernetes security, secrets management (HashiCorp Vault / AWS Secrets Manager), CI/CD security gates (SAST, DAST, Trivy image scanning), Incident Response, SLO/SLI tracking, Prometheus/Grafana alerting, and Terraform drift remediation. Must communicate trade-offs clearly under pressure.",
      resume: "Site Reliability Engineer focused on AWS and Kubernetes production stability. Integrated Trivy and SonarQube quality gates into GitLab CI pipelines blocking critical CVEs before ECR push. Migrated hardcoded credentials to AWS Secrets Manager with automatic rotation across 20 services. Defined SLO dashboards in Grafana with Alertmanager routing to PagerDuty, reducing noisy pages by 48%. Led post-incident root-cause analysis for a NAT gateway exhaustion outage and added Terraform monitoring rules."
    },
    "Junior Cloud / DevOps Engineer": {
      role: "Junior Cloud & DevOps Engineer",
      experience: "Fresher / 0–1 year",
      type: "Placement & Foundation",
      jd: "Entry-level Cloud & DevOps Engineer role for fresh graduates. Core requirements: strong Linux administration and Bash scripting, Git/GitHub branching workflows, AWS fundamentals (EC2, S3, IAM, VPC, CloudWatch), Docker basics, CI/CD concepts with Jenkins or GitHub Actions, and introductory Kubernetes deployments. Hands-on project experience and clear problem-solving explanation required.",
      resume: "Final-year Computer Science graduate trained in Multi-Cloud & DevOps foundations. Deployed a 3-tier web application on AWS using custom VPC subnets, ALB, EC2 Auto Scaling, and RDS MySQL. Wrote Bash scripts for automated log rotation and disk-space alerts. Containerized a Python Flask API using Docker Compose and created a GitHub Actions workflow to build and push images to Docker Hub. Practiced deploying pods, services, and configmaps on a local Minikube/GKE cluster."
    },
    "AIOps / Platform Engineer": {
      role: "Platform Engineer (Cloud + AIOps)",
      experience: "3–6 years",
      type: "Architecture & AI Automation",
      jd: "Seeking a Platform Engineer to unify Multi-Cloud infrastructure (AWS/Azure/GCP) with internal developer platforms, GitOps (ArgoCD), Terraform modules, and AIOps automation using Python and LLM/Agentic workflows (OpenAI/Gemini APIs). Responsibilities include reducing incident triage time, automating root-cause summaries, ensuring FinOps visibility, and scaling Kubernetes reliability.",
      resume: "Platform Engineer with 4 years across AWS, Azure AKS, and Terraform. Built reusable Terraform module library used by 6 product squads, cutting new-service onboarding from 5 days to 3 hours. Implemented ArgoCD GitOps delivery on Kubernetes with canary rollouts. Prototyped an AIOps incident triage assistant in Python calling Gemini API with Prometheus alert payloads to draft runbook checks, lowering L1 triage time by 40%."
    }
  };

  function wordCount(text) {
    return (text || "").trim().split(/\s+/).filter(Boolean).length;
  }

  function extractSkills(text) {
    const found = [];
    for (const skill of SKILL_CATALOG) {
      if (skill.match.test(text || "")) found.push(skill);
    }
    return found;
  }

  function readMemory() {
    try {
      const raw = localStorage.getItem(MEMORY_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function writeMemory(summary) {
    try {
      const existing = readMemory() || { sessions: 0, recurringGaps: [] };
      const gaps = Array.isArray(summary.gaps) ? summary.gaps.slice(0, 3) : [];
      localStorage.setItem(
        MEMORY_KEY,
        JSON.stringify({
          sessions: (existing.sessions || 0) + 1,
          lastRole: summary.role,
          lastScore: summary.overallScore,
          recurringGaps: gaps,
          updatedAt: new Date().toISOString()
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }

  /* ------------------------------------------------------------------------
     Exact InterviewX Client-Side Adaptive Follow-Up Detection
     For core questions #6+ (index >= 5) up to maxProbes: 3, check if answer
     is < 70 words OR lacks an action verb OR lacks measurable outcome/metric.
     ------------------------------------------------------------------------ */
  function answerNeedsDeeperEvidence(answerText, coreIndex, probesUsed, maxProbes = 3) {
    if (coreIndex < 5) return { needsProbe: false, reasons: [] };
    if (probesUsed >= maxProbes) return { needsProbe: false, reasons: [] };

    const text = (answerText || "").trim();
    if (!text) return { needsProbe: false, reasons: [] };

    const words = wordCount(text);
    const hasAction = ACTION_VERB_RE.test(text);
    const hasMetric = METRIC_RE.test(text);
    const reasons = [];

    if (words < 70) reasons.push("depth");
    if (!hasAction) reasons.push("action");
    if (!hasMetric) reasons.push("outcome");

    return {
      needsProbe: reasons.length > 0,
      reasons
    };
  }

  function generateAdaptiveProbe(questionObj, answerText, reasons) {
    const skill = questionObj.skill || "this system";
    if (reasons.includes("outcome")) {
      return {
        text: `You outlined the setup for ${skill}, but what measurable outcome did you personally verify—such as deployment time, uptime, latency, MTTR, or cost saved—and how was it measured?`,
        skill: `${skill} · Impact Follow-up`,
        hint: "State a concrete before-vs-after number (e.g., 'cut deploy time from 40 min to 8 min' or 'reduced 5xx alerts by 35%') and the exact tool used to measure it."
      };
    }
    if (reasons.includes("action")) {
      return {
        text: `To clarify ownership: what exact step did YOU personally design, configure, or troubleshoot in that ${skill} scenario, separate from your team or pre-existing templates?`,
        skill: `${skill} · Ownership Follow-up`,
        hint: "Switch from 'we' to 'I'. Name the specific config, command, pipeline stage, or policy you authored."
      };
    }
    return {
      text: `Let’s go deeper on ${skill}. What trade-off or failure mode worried you most in production, and how would your design handle a rollback or spike in traffic?`,
      skill: `${skill} · Trade-off Follow-up`,
      hint: "Mention one concrete failure mode, the trade-off you chose (cost vs HA vs speed), and your exact rollback or alerting path."
    };
  }

  /* ------------------------------------------------------------------------
     Generate 15 Role- & Résumé-Tailored Questions Across 3 Rounds
     ------------------------------------------------------------------------ */
  function generateQuestions({ role, experience, interviewType, jd, resume }) {
    const jdSkills = extractSkills(jd);
    const resumeSkills = extractSkills(resume);
    const topSkills = jdSkills.length ? jdSkills : SKILL_CATALOG.slice(0, 6);
    const overlap = jdSkills.filter((s) => resumeSkills.some((r) => r.key === s.key));
    const gaps = jdSkills.filter((s) => !resumeSkills.some((r) => r.key === s.key));
    const mem = readMemory();
    const roleLabel = role || "Cloud & DevOps Engineer";

    const qByKey = {
      aws: `Walk me through how you architect a highly available application on AWS using VPC subnets, ALB, IAM least-privilege, and Auto Scaling. Which failure domain do you isolate first?`,
      azure: `How have you structured Azure DevOps YAML pipelines or AKS deployments to keep staging and production safely separated?`,
      gcp: `If you deploy microservices on GKE or Cloud Run in GCP, how do you handle IAM workload identity, ingress TLS, and cost visibility?`,
      linux: `A production Linux node shows high load average and intermittent SSH timeouts. Walk me through the exact commands and sequence you run in the first 5 minutes.`,
      docker: `How do you shrink Docker image size, eliminate root execution, and keep container builds fast and reproducible across CI runners?`,
      kubernetes: `A Kubernetes deployment enters CrashLoopBackOff right after a release. Walk me through how you triage it end-to-end and prevent the same outage in future rollouts.`,
      terraform: `Explain how you manage remote Terraform state, locking, module versioning, and state drift when multiple engineers modify cloud infrastructure concurrently.`,
      ansible: `How would you use Ansible playbooks safely across 50+ servers with idempotency, secrets protection, and zero accidental restarts?`,
      cicd: `Design a production CI/CD pipeline from commit to production for a microservices app. Where do automated tests, artifact promotion, approvals, and rollbacks sit?`,
      git: `What Git branching and release strategy works best for frequent daily deployments while keeping hotfixes clean and traceable?`,
      observability: `Which golden signals, Prometheus alerts, and Grafana dashboards actually matter before an incident hits customers—and how do you prevent alert fatigue?`,
      devsecops: `How do you embed DevSecOps checks—like SAST, Trivy image scanning, and secret management—into CI/CD without slowing developers to a halt?`,
      aiops: `Where have you applied Python, AIOps, or LLM-assisted automation in DevOps workflows—and how do you guard against hallucinated actions in production?`,
      networking: `Trace a user request hitting your domain over HTTPS until it reaches a container inside a private subnet. Where do DNS, TLS, NAT, and security groups act?`,
      finops: `Your monthly cloud bill jumped 38% unexpectedly. Walk me through how you isolate the root cause and lock in recurring cost guardrails.`
    };

    // Match question difficulty to the selected experience level
    const level = /fresher/i.test(experience || "") ? "junior" : /^(5|8)/.test(experience || "") ? "senior" : "mid";
    if (level === "junior") {
      Object.assign(qByKey, {
        aws: "What are EC2, S3, IAM and VPC? Which of them have you practised, and what did you build?",
        azure: "What is Azure DevOps? Explain the stages of a simple pipeline.",
        gcp: "Name three GCP services you know and explain when you would use each.",
        linux: "Which Linux commands do you use to check files, processes, disk space and logs?",
        docker: "What is the difference between a Docker image and a container? How would you write a simple Dockerfile?",
        kubernetes: "What are a Pod, a Deployment and a Service in Kubernetes?",
        terraform: "What is Infrastructure as Code? What do terraform init, plan and apply do?",
        ansible: "What is an Ansible playbook, and what does idempotent mean?",
        cicd: "What is CI/CD? Describe a simple pipeline you have built or practised.",
        git: "What is the difference between git merge and git rebase? How do you resolve a conflict?",
        observability: "What is monitoring? Which basic metrics would you watch on a server?",
        devsecops: "Why should passwords never be stored in code? How would you keep them safe?",
        aiops: "Have you written a Python or shell script to automate a task? Explain it.",
        networking: "What happens when you type a website address in a browser? Explain DNS and HTTPS.",
        finops: "How would you avoid unexpected charges on a cloud practice account?"
      });
    } else if (level === "senior") {
      Object.keys(qByKey).forEach((k) => {
        qByKey[k] += " Also explain the design trade-offs and how you would set this standard across several teams.";
      });
    }

    const selected = [];
    const pushUnique = (obj) => {
      if (selected.length >= 15) return;
      if (selected.some((q) => q.text === obj.text)) return;
      selected.push(obj);
    };

    // Round 1 (5): Foundations, Role Fit & Résumé Walkthrough
    pushUnique({
      round: 1,
      skill: "Role Fit & Experience",
      text: `Give me a concise 60-second introduction focused on your most relevant Cloud and DevOps work for this ${roleLabel} role.`,
      hint: "Lead with your years/projects, core cloud stack, one standout production impact with a metric, and why this role matches your trajectory."
    });

    pushUnique({
      round: 1,
      skill: overlap[0] ? overlap[0].label : "Core Project Walkthrough",
      text: `Walk me through the strongest ${overlap[0] ? overlap[0].label : "Cloud/DevOps"} project on your résumé. What problem existed before you started, and what did you personally build?`,
      hint: "Use STAR: Situation (scale/pain), Task (your ownership), Action (tools & architecture), Result (measurable before-vs-after)."
    });

    // Questions taken from the candidate's own résumé lines
    String(resume || "")
      .split(/\n|•|(?<=\.)\s+/)
      .map((l) => l.trim())
      .filter((l) => l.length > 30 && /\b(built|deployed|automated|managed|designed|implemented|migrated|created|configured|reduced|developed)\b/i.test(l))
      .slice(0, 3)
      .forEach((line, n) => pushUnique({
        round: 1,
        skill: `Your résumé ${n + 1}`,
        text: `Your résumé says: “${line.slice(0, 160)}”. Explain what you did, which tools you used and what the result was.`,
        hint: "Explain your own part, the tools and a measurable result."
      }));

    for (const s of topSkills.slice(0, 3)) {
      pushUnique({
        round: 1,
        skill: s.label,
        text: qByKey[s.key] || `Explain a practical production use case where you applied ${s.label}.`,
        hint: `Anchor your answer in real commands, architecture choices, and one failure mode or metric for ${s.label}.`
      });
    }

    // Round 2 (5): Deep Technical Execution & Adaptive Evidence Probes
    for (const s of topSkills.slice(3, 8)) {
      pushUnique({
        round: 2,
        skill: s.label,
        text: qByKey[s.key] || `How do you design, monitor, and troubleshoot ${s.label} in production?`,
        hint: `Name your exact implementation steps, how you verify correctness, and one measurable impact.`
      });
    }

    const fallbackPool = [
      { key: "kubernetes", skill: "Kubernetes & Helm", text: qByKey.kubernetes },
      { key: "terraform", skill: "Terraform & IaC", text: qByKey.terraform },
      { key: "cicd", skill: "CI/CD Pipelines", text: qByKey.cicd },
      { key: "linux", skill: "Linux & Shell Scripting", text: qByKey.linux },
      { key: "observability", skill: "Prometheus, Grafana & SRE", text: qByKey.observability },
      { key: "devsecops", skill: "DevSecOps & Security", text: qByKey.devsecops },
      { key: "networking", skill: "Networking & Load Balancing", text: qByKey.networking },
      { key: "finops", skill: "Cost Optimization / FinOps", text: qByKey.finops }
    ];

    for (const item of fallbackPool) {
      if (selected.length >= 10) break;
      pushUnique({
        round: 2,
        skill: item.skill,
        text: item.text,
        hint: "Explain your diagnostic order, exact tooling, and what prevents recurrence."
      });
    }

    // Round 3 (5): Troubleshooting, Gaps, Collaboration & Ownership
    if (gaps[0]) {
      pushUnique({
        round: 3,
        skill: `${gaps[0].label} (JD Priority Gap)`,
        text: `The job description highlights ${gaps[0].label}, which appears lightly on your résumé. How would you ramp up and deliver safely with it in your first 30 days?`,
        hint: "Be honest about current exposure, connect adjacent skills you already know, and outline a concrete hands-on learning + sandbox validation plan."
      });
    }

    pushUnique({
      round: 3,
      skill: "Incident Response & Post-Mortem",
      text: `Tell me about a real outage, broken deployment, or misconfiguration you encountered. How did you stabilize production, communicate status, and eliminate the root cause?`,
      hint: "Cover blast radius, mitigation speed, stakeholder updates, blameless RCA, and the exact guardrail added afterward."
    });

    pushUnique({
      round: 3,
      skill: "Security & Reliability Trade-off",
      text: `Describe a time a developer pushed to skip a security scan, approval gate, or resource limit to meet a deadline. How did you handle that conversation?`,
      hint: "Show pragmatic engineering judgment: quantify risk, propose a fast safe alternative, and document temporary exceptions."
    });

    pushUnique({
      round: 3,
      skill: "Automation & Scale",
      text: `What repetitive manual operational task did you automate that saved meaningful engineering hours or eliminated human error?`,
      hint: "Name the before-state pain, the script/pipeline/tool you built, and the hours or error rate saved."
    });

    pushUnique({
      round: 3,
      skill: "Day-1 Readiness",
      text: `Looking at this ${roleLabel} (${experience || "target level"}) role, what single infrastructure improvement would you inspect during your first two weeks?`,
      hint: "Connect observability, CI/CD lead time, IAM hygiene, or cloud cost visibility into a practical 14-day audit."
    });

    for (const item of fallbackPool) {
      if (selected.length >= 15) break;
      pushUnique({
        round: 3,
        skill: item.skill,
        text: item.text,
        hint: "Show structured thinking, ownership, and measurable impact."
      });
    }

    const levelText = {
      junior: {
        "Incident Response & Post-Mortem": "Tell me about an error you faced in a lab or college project. How did you find and fix it?",
        "Security & Reliability Trade-off": "If a teammate asked you to skip testing to finish faster, what would you do?",
        "Automation & Scale": "What small task have you automated, or would like to automate, with a script?"
      },
      senior: {
        "Incident Response & Post-Mortem": "Describe a major production incident you led. How did you coordinate teams and prevent it from happening again?",
        "Security & Reliability Trade-off": "How have you balanced delivery speed against security and reliability across teams?",
        "Automation & Scale": "Which platform or automation strategy have you led, and what business impact did it have?"
      }
    };

    const questions = selected.slice(0, 15).map((q, idx) => ({
      id: `q-${idx + 1}`,
      coreIndex: idx,
      number: idx + 1,
      round: idx < 5 ? 1 : idx < 10 ? 2 : 3,
      skill: q.skill,
      text: (levelText[level] && levelText[level][q.skill]) || q.text,
      hint: q.hint,
      isProbe: false
    }));

    return {
      openingMessage: `Welcome to Cloud DevOps Hub Practice Room. I'm Riya, your AI technical interviewer. I've mapped ${topSkills.length} key skills from your ${roleLabel} job description against your résumé and prepared 15 tailored questions across 3 rounds. When an answer lacks concrete action or metrics, I'll ask a quick follow-up—just like a real hiring panel.`,
      questions,
      memoryUsed: !!(mem && mem.sessions > 0),
      memoryNote: mem && mem.sessions > 0
        ? `Private progress memory active: Session #${mem.sessions + 1}. Focusing on closing recurring gaps: ${(mem.recurringGaps || []).join(", ") || "measurable impact"}.`
        : "Private progress memory initialized. Future sessions remember coaching gaps—never video, résumés, or raw transcripts.",
      jdSkills: topSkills.map((s) => s.label),
      detectedGaps: gaps.map((g) => g.label)
    };
  }

  /* ------------------------------------------------------------------------
     Score a Single Answer Against the 4 Competencies
     ------------------------------------------------------------------------ */
  function scoreSingleAnswer(q, answerText, skipped, jdSkills) {
    const text = (answerText || "").trim();
    if (skipped || !text) {
      return {
        score: 0,
        quality: "skipped",
        relevance: 0,
        structure: 0,
        clarity: 0,
        evidence: 0,
        missingSignals: ["No answer submitted", "Ownership action", "Measurable outcome"],
        feedback: "You skipped this prompt. In real interviews, even framing how you would diagnose the issue scores far higher than passing.",
        strongerApproach: `For ${q.skill}, start with a 1-sentence diagnosis framework, name 2 concrete tools/commands, and share one production metric or trade-off.`
      };
    }

    const words = wordCount(text);
    const hasAction = ACTION_VERB_RE.test(text);
    const hasMetric = METRIC_RE.test(text);
    const hasStructure = STRUCTURE_RE.test(text);
    const vagueMatches = text.match(FILLER_VAGUE_RE) || [];
    const skillHits = extractSkills(text).length;

    const qSkillTokens = (q.skill + " " + q.text)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !["with", "that", "from", "your", "have", "what", "when", "this", "would", "about", "first", "into", "most"].includes(t));
    const lowerText = text.toLowerCase();
    const tokenHits = qSkillTokens.filter((t) => lowerText.includes(t)).length;

    if (words < 10 && skillHits === 0 && tokenHits === 0) {
      return {
        score: 22,
        quality: "irrelevant",
        relevance: 25,
        structure: 20,
        clarity: 32,
        evidence: 12,
        missingSignals: ["Technical specifics", "Structured reasoning", "Measurable impact"],
        feedback: "This response is too brief and doesn't yet connect to the technical question asked.",
        strongerApproach: `Answer ${q.skill} with 3–5 focused sentences: the exact tools you use, step-by-step action, and one measurable result.`
      };
    }

    let relevance = Math.min(96, 44 + tokenHits * 8 + skillHits * 9 + (words >= 35 ? 10 : 0));
    let structure = Math.min(95, 38 + (hasStructure ? 28 : 0) + (words >= 55 ? 14 : 6) + (words >= 85 ? 10 : 0));
    let clarity = Math.min(96, 52 + (words >= 25 && words <= 210 ? 22 : words > 210 ? 8 : 0) + (hasStructure ? 10 : 0) - vagueMatches.length * 6);
    let evidence = Math.min(96, 26 + (hasAction ? 26 : 0) + (hasMetric ? 28 : 0) + Math.min(16, skillHits * 5));

    if (jdSkills && jdSkills.some((sk) => lowerText.includes(sk.toLowerCase().split(" ")[0]))) {
      relevance = Math.min(98, relevance + 6);
    }

    relevance = Math.max(18, Math.round(relevance));
    structure = Math.max(18, Math.round(structure));
    clarity = Math.max(22, Math.round(clarity));
    evidence = Math.max(15, Math.round(evidence));

    const score = Math.round(relevance * 0.28 + structure * 0.22 + clarity * 0.2 + evidence * 0.3);

    const missingSignals = [];
    if (!hasAction) missingSignals.push("Personal action verb ('I built / configured / debugged')");
    if (!hasMetric) missingSignals.push("Measurable outcome (latency, MTTR, uptime, % saved)");
    if (!hasStructure) missingSignals.push("Clear flow (Problem → Action → Result)");
    if (words < 55) missingSignals.push("Depth & production trade-off");
    if (vagueMatches.length >= 2) missingSignals.push("Replace generic buzzwords with concrete evidence");

    let quality = "weak";
    if (score >= 80) quality = "strong";
    else if (score >= 62) quality = "credible";
    else if (score >= 38) quality = "weak";
    else quality = "irrelevant";

    const feedbackParts = [];
    if (score >= 80) feedbackParts.push(`Strong, role-credible answer covering ${q.skill} with clear ownership and proof.`);
    else if (score >= 62) feedbackParts.push(`Solid foundation on ${q.skill}, though a recruiter may still probe for sharper numbers or trade-offs.`);
    else feedbackParts.push(`Right now this reads as high-level rather than interview-ready proof for ${q.skill}.`);

    if (!hasMetric) feedbackParts.push("Add one concrete metric (e.g., deploy time, uptime %, cost reduction, or alert drop).");
    if (!hasAction) feedbackParts.push("Clarify what you personally implemented rather than generic team activity.");
    if (words < 55) feedbackParts.push("Expand slightly with one real failure mode or rollback consideration.");

    return {
      score,
      quality,
      relevance,
      structure,
      clarity,
      evidence,
      missingSignals,
      feedback: feedbackParts.join(" "),
      strongerApproach: `Lead with the exact problem in ${q.skill}, explain the 2–3 technical steps you owned (naming tools/configs), state one trade-off you managed, and close with the measurable before-vs-after impact.`
    };
  }

  /* ------------------------------------------------------------------------
     Build Complete Coaching Report + Role Evidence Map
     ------------------------------------------------------------------------ */
  function buildReport({ setup, answers }) {
    const jdSkillsObj = extractSkills(setup.jd || "");
    const jdSkillNames = (jdSkillsObj.length ? jdSkillsObj : SKILL_CATALOG.slice(0, 6)).map((s) => s.label);

    const reviews = answers.map((a) => {
      const scored = scoreSingleAnswer(a.question, a.text, a.skipped, jdSkillNames);
      return {
        id: a.question.id,
        number: a.question.number,
        round: a.question.round,
        isProbe: !!a.question.isProbe,
        skill: a.question.skill,
        question: a.question.text,
        answer: a.text || "",
        skipped: !!a.skipped,
        ...scored
      };
    });

    const answered = reviews.filter((r) => !r.skipped);
    const total = Math.max(1, reviews.length);

    const avg = (arr, field) => (arr.length ? Math.round(arr.reduce((s, r) => s + r[field], 0) / arr.length) : 0);
    const relevance = avg(answered, "relevance");
    const structure = avg(answered, "structure");
    const clarity = avg(answered, "clarity");
    const evidence = avg(answered, "evidence");
    const overallScore = answered.length
      ? Math.round((reviews.reduce((s, r) => s + r.score, 0) / total))
      : 0;

    const counts = { strong: 0, credible: 0, weak: 0, irrelevant: 0, skipped: 0 };
    reviews.forEach((r) => { counts[r.quality] = (counts[r.quality] || 0) + 1; });

    const completionRate = Math.round((answered.length / total) * 100);
    const credibleRate = Math.round(((counts.strong + counts.credible) / total) * 100);

    // Build Role Evidence Map (up to 6 key JD requirements)
    const combinedAnswers = answered.map((a) => a.answer).join(" \n ");
    const evidenceMap = (jdSkillsObj.length ? jdSkillsObj : SKILL_CATALOG.slice(0, 6)).slice(0, 6).map((skill, idx) => {
      const mentionedInResume = skill.match.test(setup.resume || "");
      const mentionedInAnswers = skill.match.test(combinedAnswers);
      const matchingReview = reviews.find((r) => skill.match.test(r.skill) || skill.match.test(r.question) || (!r.skipped && skill.match.test(r.answer)));
      const hasStrongProof = matchingReview && matchingReview.score >= 72;
      const status = hasStrongProof ? "Proved" : (mentionedInAnswers || mentionedInResume) ? "Partial" : "Missing";
      const importance = idx < 3 ? "High" : "Medium";

      return {
        requirement: skill.label,
        importance,
        status,
        evidence: hasStrongProof
          ? `Demonstrated in Q${matchingReview.number} (scored ${matchingReview.score}/100) with concrete technical context.`
          : mentionedInAnswers
            ? `Mentioned during the interview, but needs sharper personal ownership or measurable impact.`
            : mentionedInResume
              ? `Listed on your résumé, but not strongly backed up inside your spoken answers yet.`
              : `Not yet evidenced in your spoken answers—expect recruiters to probe this directly.`,
        nextAction: hasStrongProof
          ? "Keep a crisp 45-second STAR metric version ready for panel rounds."
          : `Prepare one hands-on ${skill.label} story: problem, command/config owned, and before-vs-after metric.`
      };
    });

    const provedCount = evidenceMap.filter((e) => e.status === "Proved").length;
    const partialCount = evidenceMap.filter((e) => e.status === "Partial").length;
    const evidenceCoverage = Math.round(((provedCount + partialCount * 0.5) / Math.max(1, evidenceMap.length)) * 100);

    const recruiterRisk = overallScore >= 76 && counts.skipped <= 1 ? "Low" : overallScore >= 56 ? "Medium" : "High";
    const verdict =
      overallScore >= 80 ? "Interview-ready momentum" :
      overallScore >= 65 ? "Close to role-ready — sharpen your proof" :
      overallScore >= 45 ? "Promising base — rebuild weak evidence" :
      "Foundations need structured practice";

    const roleReadiness = Math.min(98, Math.round(overallScore * 0.65 + evidenceCoverage * 0.35));

    // Strengths & improvements
    const dims = [
      { name: "Relevance", val: relevance },
      { name: "Structure", val: structure },
      { name: "Clarity", val: clarity },
      { name: "Evidence", val: evidence }
    ].sort((a, b) => b.val - a.val);

    const strengths = [
      `Strongest competency: ${dims[0].name} (${dims[0].val}/100) across your spoken responses.`,
      counts.strong > 0 ? `${counts.strong} answer${counts.strong > 1 ? "s" : ""} hit high-credibility interview quality.` : `Completed ${completionRate}% of the full interview simulation.`,
      provedCount > 0 ? `Clearly proved ${provedCount} core JD requirement${provedCount > 1 ? "s" : ""} in your Role Evidence Map.` : `Honest baseline captured across ${reviews.length} targeted Cloud & DevOps questions.`
    ];

    const lowestDim = dims[dims.length - 1];
    const gapNames = evidenceMap.filter((e) => e.status !== "Proved").map((e) => e.requirement).slice(0, 2);
    const improvements = [
      `Lift ${lowestDim.name} (${lowestDim.val}/100) first—it currently holds back your overall hiring signal the most.`,
      gapNames.length ? `Turn ${gapNames.join(" and ")} from Partial/Missing into proved stories with metrics.` : `Tighten answers to 60–90 seconds with explicit trade-off reasoning.`,
      counts.skipped > 0 ? `Eliminate the ${counts.skipped} skipped prompt${counts.skipped > 1 ? "s" : ""} by narrating your step-by-step diagnostic process.` : `Add before-vs-after numbers (MTTR, uptime %, deploy time, cost) to your top 3 project answers.`
    ];

    // Pick weakest non-trivial answer for Answer Retry Lab
    const candidates = reviews.slice().sort((a, b) => a.score - b.score);
    const weakest = candidates[0] || reviews[0];

    const sevenDayPlan = [
      { day: "Day 1", task: `Rewrite your weakest answer (${weakest ? weakest.skill : "top gap"}) with Problem → Action → Metric.` },
      { day: "Day 2", task: `Drill ${evidenceMap[0] ? evidenceMap[0].requirement : "AWS/Cloud"} architecture trade-offs aloud.` },
      { day: "Day 3", task: `Practice 2 Linux & Kubernetes production troubleshooting scenarios without notes.` },
      { day: "Day 4", task: `Record a 60-second CI/CD & Terraform state/drift walkthrough focusing on ownership.` },
      { day: "Day 5", task: `Add quantified impact metrics (%, min, MTTR, cost) to 3 résumé bullet points.` },
      { day: "Day 6", task: `Close JD gap: build a 30-min sandbox lab on ${gapNames[0] || "Prometheus & Grafana alerting"}.` },
      { day: "Day 7", task: `Run one fresh Cloud DevOps Hub mock session and aim to beat ${Math.min(95, overallScore + 10)}/100.` }
    ];

    const memBefore = readMemory();
    const memoryNote = memBefore && memBefore.sessions > 0
      ? `Progress memory updated (Session #${memBefore.sessions + 1}). Previous score was ${memBefore.lastScore}/100; delta: ${overallScore - memBefore.lastScore >= 0 ? "+" : ""}${overallScore - memBefore.lastScore}. Only coaching gap tags are stored—never video, résumés, or raw transcripts.`
      : `First coaching checkpoint saved privately in your browser (${improvements[0].slice(0, 80)}…). Only coaching gap tags are stored—never video, résumés, or raw transcripts.`;

    writeMemory({
      role: setup.role,
      overallScore,
      gaps: gapNames.length ? gapNames : [lowestDim.name]
    });

    return {
      overallScore,
      verdict,
      recruiterRisk,
      roleReadiness,
      completionRate,
      credibleRate,
      evidenceCoverage,
      competencies: { relevance, structure, clarity, evidence },
      distribution: counts,
      totalQuestions: reviews.length,
      strengths,
      improvements,
      memoryNote,
      evidenceMap,
      reviews,
      weakestId: weakest ? weakest.id : null,
      sevenDayPlan
    };
  }

  /* ------------------------------------------------------------------------
     Compare Retried Answer Against Original (Answer Retry Lab)
     ------------------------------------------------------------------------ */
  function compareRetryAnswer(reviewItem, newAnswerText) {
    const updated = scoreSingleAnswer(
      { skill: reviewItem.skill, text: reviewItem.question },
      newAnswerText,
      false,
      []
    );
    const delta = updated.score - reviewItem.score;
    const improvements = [];
    if (updated.evidence > reviewItem.evidence) improvements.push(`Evidence jumped +${updated.evidence - reviewItem.evidence} pts`);
    if (updated.structure > reviewItem.structure) improvements.push(`Structure jumped +${updated.structure - reviewItem.structure} pts`);
    if (updated.relevance > reviewItem.relevance) improvements.push(`Relevance jumped +${updated.relevance - reviewItem.relevance} pts`);
    if (updated.clarity > reviewItem.clarity) improvements.push(`Clarity jumped +${updated.clarity - reviewItem.clarity} pts`);
    if (!improvements.length && delta >= 0) improvements.push("Consistent technical signal maintained—add a sharper metric to push into 85+.");

    const verdict =
      delta >= 15 ? "Major breakthrough — this answer is now recruiter-ready." :
      delta >= 5 ? "Clear improvement — your proof is noticeably stronger." :
      delta >= 0 ? "Marginal gain — push deeper with an explicit number and personal action verb." :
      "Original answer scored higher — restore the concrete tools and structure you removed.";

    return {
      beforeScore: reviewItem.score,
      afterScore: updated.score,
      delta,
      improvedList: improvements,
      verdict,
      updatedFeedback: updated.feedback,
      updatedCompetencies: {
        relevance: updated.relevance,
        structure: updated.structure,
        clarity: updated.clarity,
        evidence: updated.evidence
      }
    };
  }

  global.CDHEngine = {
    SAMPLE_PRESETS,
    ACTION_VERB_RE,
    METRIC_RE,
    STRUCTURE_RE,
    wordCount,
    extractSkills,
    readMemory,
    answerNeedsDeeperEvidence,
    generateAdaptiveProbe,
    generateQuestions,
    buildReport,
    compareRetryAnswer
  };
})(window);
