const handler=require('../[...path].js');
module.exports=async function(req,res){req.query={...(req.query||{}),path:['auth','logout']};return handler(req,res);};
