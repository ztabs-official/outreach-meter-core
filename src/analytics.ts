import { check, ref, json } from "./common.ts";

export async function analytics(
  db: D1Database,
  tenant: string,
  params: URLSearchParams,
) {
  const campaign = params.has("campaign") ? ref(params.get("campaign")) : null;
  const days = Number(params.get("days") ?? 0);
  check(Number.isInteger(days) && days >= 0 && days <= 365);
  const since = days
    ? (Math.floor(Date.now() / 86400000) - days + 1) * 86400000
    : 0;
  const filter = "m.tenant=? AND m.sent>=? AND (? IS NULL OR m.campaign=?)";
  const values = [tenant, since, campaign, campaign];
  const cohort = `WITH cohort AS (
 SELECT m.id,m.campaign,m.sent,CASE WHEN m.mode='experiment' THEN m.arm ELSE 'normal' END AS variant,
 m.replied IS NOT NULL AS replied,m.positive IS NOT NULL AS positive,
 m.pixel IS NOT NULL AS openEligible,
 m.click IS NOT NULL AND EXISTS(
   SELECT 1 FROM json_each(m.links) l WHERE json_extract(l.value,'$.direct')=0
 ) AS clickEligible,
 m.click IS NOT NULL AND EXISTS(
   SELECT 1 FROM json_each(m.links) l WHERE json_extract(l.value,'$.direct')=1
 ) AS siteEligible,
 max(iif(e.kind='open' AND e.suspected=0,1,0)) AS opened,
 max(iif(e.kind='click' AND e.suspected=0,1,0)) AS clicked,
 max(iif(e.kind IN ('visit','conversion') AND e.suspected=0,1,0)) AS visited,
 max(iif(e.kind='conversion' AND e.suspected=0,1,0)) AS converted,
 sum(iif(e.suspected=1,1,0)) AS suspected,
 sum(iif(e.suspected=1 AND e.kind='open',1,0)) AS suspectedOpens,
 sum(iif(e.suspected=1 AND e.kind='click',1,0)) AS suspectedClicks,
 sum(iif(e.suspected=1 AND e.kind IN ('visit','conversion'),1,0)) AS suspectedVisits
 FROM messages m LEFT JOIN events e ON e.message=m.id WHERE ${filter} GROUP BY m.id)`;
  const totals = `count(*) AS sent,sum(replied) AS replies,sum(positive) AS positive,
   round(1.0*sum(positive)/count(*),6) AS positiveRate,
   sum(openEligible) AS openEligible, sum(clickEligible) AS clickEligible,
   sum(opened) AS opens, sum(clicked) AS clicks, sum(visited) AS visits,
   sum(siteEligible) AS siteEligible, sum(converted) AS conversions,
   round(1.0*sum(visited)/nullif(sum(siteEligible),0),6) AS siteRate,
   round(1.0*sum(opened)/nullif(sum(openEligible),0),6) AS openRate,
   round(1.0*sum(clicked)/nullif(sum(clickEligible),0),6) AS clickRate,
   sum(suspected) AS suspected, sum(suspectedOpens) AS suspectedOpens,
   sum(suspectedClicks) AS suspectedClicks, sum(suspectedVisits) AS suspectedVisits`;
  const query = (sql: string) => db.prepare(sql).bind(...values);
  const [groups, series, recent, previews] = await db.batch<
    Record<string, unknown>
  >([
    query(
      `${cohort} SELECT campaign,variant,${totals} FROM cohort GROUP BY campaign,variant ORDER BY max(sent) DESC`,
    ),
    query(
      `${cohort} SELECT date(sent/1000,'unixepoch') AS day,${totals} FROM cohort GROUP BY day ORDER BY day`,
    ),
    query(`WITH selected AS (SELECT * FROM messages m WHERE ${filter})
 SELECT ref,campaign,kind,at,suspected,link FROM (
 SELECT m.ref,m.campaign,e.kind,e.at,e.suspected,e.link FROM selected m JOIN events e ON m.id=e.message
 UNION ALL SELECT ref,campaign,'reply',replied,0,NULL FROM selected WHERE replied IS NOT NULL
 UNION ALL SELECT ref,campaign,'positive',positive,0,NULL FROM selected WHERE positive IS NOT NULL
 ) ORDER BY at DESC LIMIT 100`),
    db
      .prepare(
        "SELECT count(*) AS count FROM messages WHERE tenant=? AND sent IS NULL AND (? IS NULL OR campaign=?)",
      )
      .bind(tenant, campaign, campaign),
  ]);
  return json({
    groups: groups.results,
    series: series.results,
    recent: recent.results,
    previews: previews.results[0].count,
  });
}
