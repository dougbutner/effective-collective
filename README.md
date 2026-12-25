# Effective Collective

# About this Repo
This README contains an overview of the Effective Collective project

| Folder | What it holds |
| --- | --- |
| [Effective Collective Paper](Effective%20Collective%20Paper) | The paper, one file per section |
| [antelope](antelope) | Smart contracts for Antelope chains such as Telos and XPR Network, one folder each |
| [evm](evm) | Solidity contracts for Ethereum, its layer 2s, and the XRP and Bitcoin sidechains |
| [solana](solana) | A Rust program for Solana |
| [sui](sui) | Move contracts for Sui |
| [stacks](stacks) | Clarity contracts for Stacks, a layer on Bitcoin |
| [fiat](fiat) | Divides money in a bank account by the same weights, as a payment file for the bank |
| [flow](flow) | A payment splitter with its own site: one address gets paid, and forwards exact percentages to others |
| [CHAINS.md](CHAINS.md) | How the blockchains compare, including XRP and Bitcoin |

The 0.0.1 draft of the paper is in the folder **"Effective Collective Paper."** You can read an overview of it below. 

## A simple system, with Tetra for more
Effective Collective is kept simple on purpose. Each collective is managed by **whoever sets up its contracts**. That operator verifies the first members, removes false accounts, and can upgrade the contracts on chains that allow it. There is no council and there are no elections.

For more advanced needs, use [Tetra](https://know.tetra.earth). It has ways to create accountability that this simplified version doesn't:

| | Effective Collective | Tetra |
| --- | --- | --- |
| Who manages it | Whoever sets up the contracts | Leaders elected in face-to-face meetings, for limited terms |
| Changing rules | The operator | Proposed by Representatives, approved by Chiefs |
| Judging projects | People read reports and move their support | Deliverables are rated |
| Reputation | None | Levels, connections, and accolades on a Passport |
| Supporting your own project | Allowed, and publicly visible | Not covered by its documentation |

The two currencies are separate. ∑ is equal for everyone, and Tetra's RA is not related to it.

## Directory

- [Abstract](Effective%20Collective%20Paper/a.%20Abstract.md)
- [Introduction](Effective%20Collective%20Paper/b.%20Introduction.md)
- [System Overview](Effective%20Collective%20Paper/c.%20System%20Overview.md)
- [Accounts](Effective%20Collective%20Paper/d.%20Accounts.md)
- [Currency](Effective%20Collective%20Paper/e.%20Currency.md)
- [Projects](Effective%20Collective%20Paper/g.%20Projects.md)
- [Communities and Sovereign Areas](Effective%20Collective%20Paper/h.%20Communities%20and%20Sovereign%20Areas.md)
- [Leadership](Effective%20Collective%20Paper/i.%20Leadership.md)
- [Time-based Economy](Effective%20Collective%20Paper/j.%20Time-based%20Economy.md)
- [Garden Fund](Effective%20Collective%20Paper/k.%20Garden%20Fund.md)
- [Administration](Effective%20Collective%20Paper/l.%20Administration.md)
- [Individuality (Verification)](Effective%20Collective%20Paper/m.%20Individuality%20%28Verification%29.md)
- [Transitioning from FIAT](Effective%20Collective%20Paper/n.%20Transitioning%20from%20FIAT.md)
- [Ignorance and Information](Effective%20Collective%20Paper/o.%20Ignorance%20and%20Information.md)


# Abstract

Effective provides **daily income** to every collaborator in the system, and facilitates collaboration in the **funding of social and elective projects through collective choice**. 

**Individuals become collaborators** by registering for a free digital wallet. Every day, each verified collaborator can claim and direct three equal amounts of Effective.

The first amount is **Sovereign**, and supports leaders who fund projects related to the geopolitical areas where the person lives. The second is **Elective**, and directly supports any project they choose. The third is **Primary**, and is spendable similar to crypto and FIAT currencies. 

Collaborators set their support once as **weights**, and projects **claim** everything those weights have earned. 

# Introduction
>"A small group of  with the right ideas using the right means can change the world"
> \- Ervin Laszlo


Modern Social structures create "winners" and "losers" through inherit competition. We propose a socioeconomic system without competition to re-imagine the biggest social structures, the economy and the government, as **collaborative coordinators**, in harmony with humanity and nature. 

In elections, we have **one winner**, and several losers. In capitalistic economies, the companies that survive and increase their capital and returns are the "winners" while the rest are the "losers". Unfortunately, in both of these systems the real losers are the people and planet Earth, manipulated and mutilated in order for corporations and politicians to continue to "win".

**Competition creates dissonance** and imbalance, as one side is always more powerful than the other, which creates a constant struggle. 

**Balance can be created by introducing another, harmonious layer of energy exchange** where freely-distributed currency is summed together by intentional, collaborative citizens to be used for the harmonious mutual benefit of the **individual**, the **collective**, and **Gaia**. (harmony, resonance)

## Collaborative requirements
Each person (**collaborator**) should be able to claim the same amount of collaborative power once per day, represented by digital currency. 

This digital currency should be a **cryptocurrency tradable for other cryptocurrencies and FIAT**. Each collaborator should also be given a daily amount of cryptocurrency to spend and trade with.

The portion of this digital currency distribution pegged for collaboration should be **claimable by elective projects**, or by leaders' lists of social projects related to a geographically-bound collective (Town, nation, etc). Which projects and leaders can claim the currency should be chosen before it is earned, and published in a pseudo-anonymous list. This list of recipients should be able to be changed at any time, but only by the collaborator themselves. 

This system will allow any number of people to pool their freely-given resources together to support projects that seek to create meaningful change in themselves, the collective and Gaia. 

Projects seeking collaborators should be expressed in a **proposal that follows a standard format**. 

Any collaborator should be able to easily see these proposals, and compare them through visual and textual representations of the proposed stakeholders, requirements and intended impact.

Periodically, projects should automatically publish a  report giving facts about how funds were spent. This report should display transaction history visually. Project leaders can use this opportunity to update any changes to their proposal, or add relevant information to the report, such as which goals were fulfilled, changes to existing goals, and new goals. 

**Every project** that has collaborators **will receive funds** in this system, no matter if two people are collaborating or two million. Funding amount is equal to the number of people collaborating multiplied by their desire to collaborate on one project more than another. 

**Each collaborator** should be able to choose a large, but not infinite, number of projects to support. They should be able to **choose** what proportion of their support goes to each **project**.

Finally, **pseudo-anonymity** should be applied to leader candidates, so collaborators consider the leader's list of supported projects, not their name. Pseudo-anonymity should also be applied to the collaborators themselves so that data can be public without being tied to an actual person. This anonymity should operate at all levels of the system, so no one has access to a list of the collaborators choices, nor who the candidates are. 

## Introduction Summary

In this paper, we describe a system that allows people to **focus collectively** to create desired change in themselves, the human collective, and Gaia. This system is modeled on **abundance** and **collaboration**, and values people's opinions while also rewarding them for participating. 

# Overview

## What is Effective
Effective is a **collaborative economy** that works by giving people **daily currency** to (1) spend or save, (2) put towards social services and (3) support elective projects. The **sum** of every person's contribution is **given to projects** in a public registry **to complete the project's stated objectives**. 

## Key Points of Effective
- **Free digital currency** (∑) claimable daily
	- Daily, each person gets 432∑ split three ways: 
		- For **themselves** (144∑ claimed to their wallet)
		- For **Social projects** where they live (144∑ shared between their community, city, county, state, nation, and world, highest at the community)
		- For **Elective projects** they choose (144∑ claimable by the projects on their list) 
- Goal is to harmonize **Individual**, **Collective** and **Gaia**
- **Transparent Projects** & Democratic **Social Leadership** 
- People must be **verified** and only hold one account
	- Verification is not linked to Gov ID, but hashed biometric data
	- Biometric data unrecoverable from hash, but can be used to ensure only one account per person
- Three "**wallets**" Per Person (Same as Mentioned Earlier)
	- Debit-like **spending account**
	- Editable list of **supported elective projects**, each with a weight
	- Editable supported **social leaders** list
- **Social projects** provide free public services
	- Citizens choose public leaders anonymously based on lists of social projects they support
	- **Funding** directed by social leaders' **public lists**
	- **World**, **Nation**, **State**, **County**, **City**, & **Community** levels
- **Elective projects** Funding for any type of project
	- May be **public**, or **private**
	- May be **locational** (e.g. housing), or **non-locational** (e.g. app)
	- May **reward** collaborators by amount contributed (e.g. Sandwich shop)
- Every actor stored in on **blockchain**, with human-actors pseudo-anonymous
	- **Projects**' components and financial reporting
	- **Leaders**' supported social projects
	- **Individuals'** supported elective projects and social leaders
<!--stackedit_data:
eyJoaXN0b3J5IjpbMTYyOTg0Nzg3MCwxOTI4MTI1NjcxLDE3Nz
EyNDU4MTksLTgwNjEyNzMxNSw3NTY5NTgxNjEsNjM1MDU4OTg5
LC05MzQ1NjYyMjQsNTM4Njg5MjEsLTg3MjI3MzY4LDIwNTQwND
k0MzgsMTg3NTU1NzkzMiwtNTQxMjk3NDkyLDU3NjAwNTM1Niwt
MTY5Nzk2Mzk3NCwxMjQ4MjAxMTg1LC0yMDk2NjY2NTc0LC0yNT
AzNjcyMzNdfQ==
-->
