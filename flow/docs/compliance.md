# Compliance

> This is general information, not legal advice. Laws differ, change, and depend on details. Ask a local lawyer or accountant before you rely on it.

Start with the [map](https://dougbutner.github.io/effective-collective/#/law) for your nation and those of your recipients. Then use this page to work out which rules apply to you.

## The main question: whose money is it?

**Your own income, sent on by your own choice.** You are paid, and part of it goes to your landlord, your suppliers or causes you support. In most places this is the same as making those payments yourself. You owe tax on your income, and you keep records.

**Shared income, divided by agreement.** Bandmates, co-authors or partners divide a payment that belongs to all of them. Write the shares down in a contract. Each person usually reports their own share.

**Other people's money.** You receive money that belongs to others and pass it on, as a business. This is where licences come in, whatever technology you use.

## When you may need a licence

### United States
FinCEN, the financial crime regulator, treats a person who accepts value from one person and transmits it to another as a money transmitter. That applies to crypto too. Its [2019 guidance](https://www.fincen.gov/sites/default/files/2019-05/FinCEN%20CVC%20Guidance%20FINAL.pdf) weighs, among other things, who owns the value and whether the person in the middle has total independent control over it. It also says these rules can reach whoever owns or operates a decentralised application. States license money transmitters as well.

A splitter you can change gives you more control than a locked one. That can matter if the money isn't yours.

### European Union
Under MiCA, firms that provide crypto services to clients need authorisation. That includes transferring crypto for clients. The transition period [ended on 1 July 2026](https://www.esma.europa.eu/sites/default/files/2026-06/ESMA75-113276571-1710_Public_Statement_MiCA_transitional_period_ends.pdf). Dividing your own money isn't a service to clients.

### Elsewhere
Most nations that allow crypto follow the FATF standard. Businesses that transfer virtual assets for others must be licensed or registered, know their customers, and pass on who is paying whom.

## Other rules that can apply

| Situation | Rules to check |
| --- | --- |
| You pay staff through a splitter | Payroll tax, minimum wage, and whether wages may be paid in crypto at all |
| You collect donations | Charity registration, fundraising permits, receipts for donors |
| People buy a place on the list and expect income | Investment and securities law. Get advice before you offer this |
| You sell goods and are paid in crypto | Sales tax or VAT on the full price, not just on your share |
| Recipients live in other nations | Their rules too, and sometimes currency controls |

## Sanctions

Sanctions apply to ordinary people as well as companies, and a contract doesn't check them for you.

- Look up recipients in the lists that apply to you, such as the [U.S. list](https://sanctionssearch.ofac.treas.gov/), the [EU map](https://www.sanctionsmap.eu/) and the [UN list](https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list).
- Some places are under broad U.S. sanctions: Cuba, Iran, North Korea, Crimea and the so-called Donetsk and Luhansk People's Republics.
- Check again when you change the list.

## Tax

Many tax offices treat crypto as property. Then two things can be taxed: what you receive, at its value that day, and any gain when you pass it on. A split usually counts as a payment by the person whose income it is, not as a way to avoid having received it.

## Records to keep

- the splitter's address and network
- who each recipient is, and why they get that share
- the date and reason for each change to the list
- each payment, its value in your currency that day, and the transaction link

Everything on a public blockchain stays visible to everyone. Don't put names or private details in a memo. In the EU, an address linked to a person can count as personal data.

## How the map is made

Each nation gets one of four labels:

| Label | Meaning |
| --- | --- |
| Allowed | No ban in the newest source we have |
| Restricted | Partly banned, for example for payments or for banks |
| Banned | Generally prohibited |
| No record | None of our sources covers it |

The sources, newest rule first:

1. news of a change in the law, for nations where it is newer than the surveys
2. the FATF's table of June 2026, which nations fill in themselves
3. the Atlantic Council's map of May 2025
4. the U.S. Law Library of Congress survey of November 2021

Where the FATF and the Atlantic Council differ, the map shows the stricter one. Only the 2021 survey covers some smaller nations, and the map says so.

Found a mistake, or a new law? Edit [countries.json](../site/src/data/countries.json), add your source, and open a pull request.
