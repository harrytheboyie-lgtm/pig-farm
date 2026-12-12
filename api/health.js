const handler=require('./[...path].js');
module.exports=async function(req,res){req.query={...(req.query||{}),path:['health']};return handler(req,res);};
