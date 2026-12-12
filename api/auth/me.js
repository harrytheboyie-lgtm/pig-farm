const handler=require('../[...path].js');
module.exports=async function(req,res){req.query={...(req.query||{}),path:['auth','me']};return handler(req,res);};
