<?php
// Test-only HTTP substitute: the original drivers execute unchanged, without
// Composer, Laravel, network access, or merchant credentials.
namespace GuzzleHttp {
 class Stream {public function __construct(private string $body){} public function getContents(){return $this->body;}}
 class Response {public function __construct(private string $body){}public function getBody(){return new Stream($this->body);}}
 class Client {
  public function __construct(array $options=[]){}
  public function post($url,$options=[]){return $this->request('POST',$url,$options);}
  public function get($url,$options=[]){return $this->request('GET',$url,$options);}
  private function request($method,$url,$o){
   $h=$o['headers']??[];$body=null;
   if(isset($o['json'])){$body=json_encode($o['json']);$h['Content-Type']??='application/json';}
   if(isset($o['form_params'])){$body=http_build_query($o['form_params']);$h['Content-Type']??='application/x-www-form-urlencoded';}
   if(isset($o['body']))$body=$o['body'];
   if(isset($o['auth']))$h['Authorization']='Basic '.base64_encode(implode(':',$o['auth']));
   $GLOBALS['calls'][]=array_filter(['method'=>$method,'url'=>$url,'headers'=>$h,'body'=>$body],fn($v)=>$v!==null);
   if(!$GLOBALS['replies'])throw new \RuntimeException('Unexpected test HTTP request');
   $r=array_shift($GLOBALS['replies']);return new Response(is_string($r)?$r:json_encode($r));
  }
 }
}
namespace {
 $input=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);
 $GLOBALS['replies']=$input['replies']??[];$GLOBALS['calls']=[];$GLOBALS['raw']=$input['raw']??'';
 $_SERVER['HTTP_HOST']='127.0.0.1:3100';$_SERVER['REMOTE_ADDR']='127.0.0.1';
 foreach($input['headers']??[] as $k=>$v)$_SERVER['HTTP_'.strtoupper(str_replace('-','_',$k))]=$v;
 require __DIR__.'/../src/Contracts/PaymentGatewayInterface.php';
 require __DIR__.'/../src/Exceptions/PaymentException.php';
 require __DIR__.'/../src/Drivers/AbstractGatewayDriver.php';
 $map=['bkash_tokenize'=>'BkashTokenize','bkash_pwg'=>'BkashPwg','nagad'=>'Nagad','rocket'=>'Rocket','upay'=>'Upay','sslcommerz'=>'SSLCommerz','aamarpay'=>'Aamarpay','surjopay'=>'SurjoPay','sonalipay'=>'SonaliPay','portpay'=>'PortPay','eps'=>'Eps','stripe'=>'Stripe','paypal'=>'PayPal','binance_pay'=>'BinancePay','nowpayments'=>'NowPayments','bangla_qr'=>'BanglaQr'];
 $name=$map[$input['code']].'Driver';require __DIR__.'/../src/Drivers/'.$name.'.php';
 eval('class FixtureDriver extends \\PayBridge\\Payment\\Drivers\\'.$name.' {public function generateUuid():string{return "test-order";} protected function getRawBody():string{return $GLOBALS["raw"];}}');
 $driver=new FixtureDriver($input['config']??[]);$method=$input['method'];
 if(!in_array($method,['pay','verify','refund','webhook'],true))throw new \RuntimeException('Invalid test method');
 $result=$driver->$method($input['data']??[]);
 echo json_encode(['result'=>$result,'calls'=>$GLOBALS['calls']],JSON_THROW_ON_ERROR);
}
