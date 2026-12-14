/**
 * [공정 4-20261213] MongoDB Replica Set(rs0) 초기화 스크립트 (mongosh 실행용)
 * 사용 예: mongosh --file mongo-rs-init.js
 * (프로덕션 3노드 RS 구성 시 members 배열을 실제 3개 서버 IP:포트 로 변경)
 */
rs.initiate({
  _id: 'rs0',
  members: [
    { _id: 0, host: '127.0.0.1:27017' }
  ]
});
printjson(rs.status());
