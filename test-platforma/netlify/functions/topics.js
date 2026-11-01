const { db, verify, res, bearer } = require('./_lib');

exports.handler = async e => {
  try {
    if (!verify(bearer(e))) return res(401, { error: 'Qayta kiring' });
    return res(200, { topics: await db('topics?select=num,title,published&order=num') });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
